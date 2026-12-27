// SPDX-License-Identifier: Apache-2.0
// Execute the exact embedded worker with a Node message port, then hand
// its files to the real filesystem CLI. This is separate from UI tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { createKnowledgeImageV5 } from '@knolo/core';
import { archive } from './lab-archive.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const sha = (data) => createHash('sha256').update(data).digest('hex');
const read = (p) => readFileSync(join(here, p));
const html = read('Search-lab.html').toString('utf8');
const assets = JSON.parse(html.match(/<script type="application\/json" id="assets">(.+?)<\/script>/)[1]);
const bridge = `
import { parentPort } from 'node:worker_threads';
globalThis.self = {
  addEventListener: (_, fn) => parentPort.on('message', (data) => fn({ data })),
  postMessage: (m, transfer) => parentPort.postMessage(m, transfer),
  close: () => parentPort.close(),
};
`;
const code = bridge + Buffer.from(assets.worker, 'base64').toString('utf8');
const source = new URL('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

function execute(input, cancelOnStart = false) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(source);
    const timer = setTimeout(() => {
      worker.terminate();
      reject(new Error('Lab timeout'));
    }, 120000);
    const replies = [], ticks = [];
    worker.on('message', (m) => {
      if (m.progress) ticks.push(m.progress);
      else replies.push(m.cancelled ? { cancelled: true } : m.answer);
    });
    worker.on('error', reject);
    worker.on('exit', (status) => {
      clearTimeout(timer);
      if (status || replies.length !== 1) return reject(new Error('Incomplete run'));
      resolve({ answer: replies[0], ticks });
    });
    worker.postMessage(input);
    if (cancelOnStart) worker.postMessage({ cancel: true });
  });
}

function sample(key) {
  return {
    image: Buffer.from(assets[key].image, 'base64'),
    policy: Buffer.from(assets.policy, 'base64'),
    questions: structuredClone(assets[key].questions), showText: true, strict: false, inspect: false,
  };
}
function custom(value, need, query, policy = JSON.parse(read('policy.json'))) {
  const image = createKnowledgeImageV5({
    policy, objects: [{ kind: 'chunk', meta: { source: 'sample' }, bytes: Buffer.from(value) }],
  }).bytes;
  return {
    ...sample('windows'), image, policy: Buffer.from(JSON.stringify(policy)), showText: false,
    questions: {
      ...sample('windows').questions, limits: [1], cases: [{ id: 'CUSTOM', query, need }],
    },
  };
}

async function reproduce(t, input, exit) {
  const preview = await execute({ ...input, inspect: true });
  assert.equal(preview.ticks.length, 0);
  assert.deepEqual(Object.keys(preview.answer), ['author']);
  const { answer: a, ticks } = await execute({ ...input, expectedPlan: preview.answer.author.planHash });
  assert.equal(a.error, undefined);
  assert.deepEqual(a.author, preview.answer.author);
  assert.equal(a.author.planHash, sha(a.author.raw));
  assert.equal(a.report.planSha256, a.author.planHash);
  assert.equal(a.report.searches, 2 * input.questions.cases.length * input.questions.limits.length);
  assert.deepEqual(ticks.map((v) => v.done), Array.from({ length: a.report.searches }, (_, i) => i));
  assert.equal(a.exports.length, a.report.searches);
  assert.equal(a.digest, sha(a.saved));
  const temp = mkdtempSync(join(tmpdir(), 'receipt lab '));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 3 }));
  const save = (p, data) => writeFileSync(join(temp, p), data, { flag: 'wx', mode: 0o600 });
  mkdirSync(join(temp, 'run'));
  save('image.v5', input.image);
  save('policy.json', input.policy);
  save('questions.json', JSON.stringify(input.questions));
  save('plan.json', a.author.raw);
  save('run/report.json', a.saved);
  for (const e of a.exports) {
    assert.match(e.name, /^run\/(?:before|after)-[1-8]-[1-6]\.json$/);
    save(e.name, e.data);
    const saved = JSON.parse(Buffer.from(e.data));
    assert.deepEqual(saved.redacted, { caller: true });
    assert.equal(Object.hasOwn(saved.receipt, 'caller'), false);
    assert.equal(Object.hasOwn(saved.receipt, 'recordDigest'), false);
  }
  const run = (name, ...args) => spawnSync(process.execPath, [
    join(here, name), 'image.v5', 'policy.json', ...args,
  ], { cwd: temp, windowsHide: true, timeout: 90000, maxBuffer: 4 * 1024 * 1024 });
  const plan = run('pin-passages.mjs', 'questions.json', '--check', 'plan.json');
  assert.equal(plan.status, 0, plan.stderr.toString());
  const check = run('read-window.mjs', 'plan.json', ...(input.strict ? ['--require-all'] : []),
    '--recheck', 'run', a.digest);
  assert.equal(check.status, exit, check.stderr.toString());
  assert.ok(check.stderr.toString().includes('Rechecked all ' + a.report.searches + ' saved receipts'));
  assert.deepEqual(check.stdout, Buffer.from(a.saved));
  return a;
}

test('the HTML pins exact public examples, native readers and a single executable script', () => {
  assert.equal(assets.version, JSON.parse(read('package.json')).version);
  assert.deepEqual(Buffer.from(assets.license, 'base64'), read('LICENSE'));
  assert.deepEqual(Buffer.from(assets.notice, 'base64'), read('NOTICE'));
  for (const [name, hash] of Object.entries(assets.readers)) assert.equal(sha(read(name)), hash);
  for (const [key, file] of [['windows', 'windows.v5'], ['sheet', 'files.v5']]) {
    assert.deepEqual(sample(key).image, read(file));
    assert.deepEqual(sample(key).policy, read('policy.json'));
  }
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  const pin = createHash('sha256').update(scripts[0][1]).digest('base64');
  assert.ok(html.includes("script-src 'sha256-" + pin + "'"));
  assert.ok(html.includes("connect-src 'none'"));
});

test('Windows compares IDs behind identical pass counts and rechecks every export', async (t) => {
  const a = await reproduce(t, sample('windows'), 1);
  assert.deepEqual(a.report.selected.lost, ['WORKTREE']);
  assert.deepEqual(a.report.selected.gained, ['GIT']);
  assert.equal(a.report.firstPassing, 2);
  assert.equal(a.report.selected.oldPass, a.report.selected.newPass);
  assert.equal(a.report.runs[0].rows[0].bytes, 313);
});

test('the new two-hit setting actually receives the second passage', async (t) => {
  const input = sample('windows');
  input.strict = true;
  input.questions.after = 2;
  const a = await reproduce(t, input, 0);
  assert.equal(a.report.selected.newPass, 3);
  assert.deepEqual(a.report.runs.at(-1).rows[0].ranks, [2]);
  assert.equal(a.views.find((v) => v.file === 'after-2-1.json').hits[1].end, 313);
});

test('worksheet distinguishes a missing card from a one-byte-short rule', async (t) => {
  const input = sample('sheet');
  input.questions.maxExcerptBytes--;
  input.strict = true;
  const a = await reproduce(t, input, 1);
  assert.deepEqual(a.report.runs.map((r) => [r.side, r.limit, r.rows[0].issues[0].reason,
    r.rows[0].issues[0].missing]), [
    ['before', 1, 'short', 1], ['before', 2, 'short', 1], ['before', 3, 'short', 1],
    ['after', 1, 'absent', 163], ['after', 2, 'short', 1], ['after', 3, 'short', 1],
  ]);
  assert.equal(a.report.firstPassing, null);
});

test('a private CRLF quote with context can be checked without publishing hit text', async (t) => {
  const quote = '封签完好。';
  const input = custom('private label 🗂\r\nA\r\n' + quote + '\r\nB\r\n' + quote,
    [{ quote, prefix: 'B\r\n' }], 'private');
  input.showText = true; // A private image still fails the public-image digest check.
  const a = await reproduce(t, input, 0);
  assert.ok(a.views.every((v) => v.hits.every((h) => !Object.hasOwn(h, 'excerpt'))));
  assert.ok(!JSON.stringify(a).includes('private label'));
});

test('ambiguity, rights, budget and termless controls stop before publishing any report', async () => {
  const policy = JSON.parse(read('policy.json'));
  policy.rules = policy.rules.filter((r) => r.action === 'query');
  const input = sample('sheet');
  input.image = new Uint8Array(1024 * 1024);
  for (const [bad, error] of [
    [custom('echo echo', [{ quote: 'echo' }], 'echo'), 'AMBIGUOUS'],
    [custom('annual', 'empty', 'absent', policy), 'ACCESS'],
    [custom('annual', 'empty', '14'), 'TERMS'],
    [custom('\ufeffAnnual fee', [{ quote: 'fee' }], 'annual'), 'EXCERPT_BOM'],
    [input, 'BUDGET'],
  ]) {
    const { answer } = await execute(bad);
    assert.equal(answer.error, error);
    for (const k of ['author', 'exports', 'report', 'saved', 'views']) assert.ok(!(k in answer));
  }
});

test('the evidence archive uses fixed names, STORE and standard ZIP CRC32', async () => {
  const data = new TextEncoder().encode('123456789');
  const file = { name: 'plan.json', data };
  const view = new DataView(await archive([file]).arrayBuffer());
  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(view.getUint16(8, true), 0);
  assert.equal(view.getUint32(14, true), 0xcbf43926);
  const end = view.byteLength - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  const position = view.getUint32(end + 16, true);
  assert.equal(view.getUint32(position, true), 0x02014b50);
  assert.equal(view.getUint32(position + 16, true), 0xcbf43926);
  assert.equal(view.getUint32(position + 42, true), 0);
  assert.throws(() => archive([file, file]));
  assert.throws(() => archive([{ name: 'note.txt', data }]));
});

test('a receiver can make a private, single-mount config without trusting any sender paths', (t) => {
  const temp = mkdtempSync(join(tmpdir(), 'local host '));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 3 }));
  const run = (...args) => spawnSync(process.execPath, [join(here, 'lab-config.mjs'), ...args],
    { cwd: temp, windowsHide: true, timeout: 15000, encoding: 'utf8' });
  for (const name of ['windows', 'sheet']) {
    const output = name + '.json';
    const result = run(name, '2', '313', output);
    assert.equal(result.status, 0);
    assert.equal(result.stdout, '');
    assert.ok(!result.stderr.includes(temp));
    const config = JSON.parse(readFileSync(join(temp, output)));
    assert.equal(config.mounts.length, 1);
    assert.equal(config.mounts[0].id, sample(name).questions.imageId);
    assert.equal(sha(readFileSync(config.mounts[0].path)), sha(sample(name).image));
    assert.equal(sha(readFileSync(config.mounts[0].policyPath)), sha(sample(name).policy));
    assert.equal(run(name, '2', '312', output).status, 2);
    assert.equal(JSON.parse(readFileSync(join(temp, output))).maxExcerptBytes, 313);
  }
  assert.equal(run('custom', '1', '1', 'custom.json').status, 2);
  assert.equal(run('sheet', '1', '8193', 'large.json').status, 2);
});

test('an inspected plan names the exact input bytes before any reader runs', async () => {
  const input = sample('windows');
  const preview = await execute({ ...input, inspect: true });
  const expectedPlan = preview.answer.author.planHash;
  const policy = Buffer.concat([input.policy, Buffer.from(' ')]);
  const changed = await execute({ ...input, policy, expectedPlan });
  assert.equal(changed.ticks.length, 0);
  assert.deepEqual(changed.answer, { error: 'REVISED' });
});

test('cancelling a worker discards all receipts and a new run starts independently', async () => {
  const input = sample('windows');
  const old = await execute(input, true);
  assert.deepEqual(old.answer, { cancelled: true });
  assert.ok(old.ticks.length < 12);
  input.questions.after = 2;
  const fresh = await execute(input);
  assert.equal(fresh.ticks.length, 12);
  assert.equal(fresh.answer.report.accepted, true);
});

function savedScope(t, input, answer) {
  const { exports, scopeDigest } = answer;
  const dir = mkdtempSync(join(tmpdir(), 'scope test '));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  mkdirSync(join(dir, 'run'));
  mkdirSync(join(dir, 'scope'));
  const save = (name, b) => writeFileSync(join(dir, name), b, { flag: 'wx' });
  save('image.v5', input.image);
  save('policy.json', input.policy);
  save('questions.json', JSON.stringify(input.questions));
  save('plan.json', answer.author.raw);
  save('run/report.json', answer.saved);
  for (const item of exports) save(item.name, item.data);
  const result = (digest = scopeDigest) => spawnSync(process.execPath, [
    join(here, 'verify-scope.mjs'), dir, digest,
  ], { cwd: dir, encoding: 'utf8', timeout: 120000, windowsHide: true });
  const mcp = (digest = scopeDigest) => spawnSync(process.execPath, [
    join(here, 'proof.mjs'), 'scopes', dir, digest,
  ], { cwd: dir, encoding: 'utf8', timeout: 120000, windowsHide: true });
  return { dir, result, mcp };
}

function crossing() {
  const input = sample('windows');
  input.other = sample('sheet').image;
  input.questions.after = 2;
  input.questions.cases[2].query = 'blank advances width';
  input.strict = true;
  return input;
}

test('a new answer survives while the second visible pack changes an empty control', async (t) => {
  const input = crossing();
  const { ticks, answer } = await execute(input);
  assert.equal(answer.error, undefined);
  assert.equal(answer.report.accepted, true);
  assert.deepEqual(answer.report.selected.gained, ['GIT']);
  assert.deepEqual(ticks.map(p => p.done), Array.from({ length: 18 }, (_, i) => i));
  assert.ok(ticks.every(p => p.total === 18));
  const { scope, scopeDigest, exports } = answer;
  assert.equal(scope.approvedSha256, answer.digest);
  assert.deepEqual(scope.checks.map(c => c.passed), [2, 3]);
  const [both, only] = scope.checks;
  assert.equal(answer.companionHits.length, 1);
  const [unexpected] = answer.companionHits;
  assert.equal(unexpected.number, 3);
  assert.equal(unexpected.end, Buffer.byteLength(unexpected.excerpt));
  assert.ok(unexpected.excerpt.length && unexpected.start === 0);
  assert.equal(unexpected.objectId, 'sha256-7c2248f8e4455a76e48843340062097fd1451cf1abf15274e5ff5eedb3c7322a');
  assert.deepEqual(both.rows.map(r => r.ok), [true, true, false]);
  assert.deepEqual(both.rows[2].sources.map(s => s.hits), [0, 1]);
  assert.deepEqual(only.rows[2].sources.map(s => s.hits), [0]);
  assert.deepEqual(both.rows[2].issues, [{ reason: 'unexpected-hit' }]);
  assert.equal(exports.length, 22);
  assert.equal(scopeDigest, sha(exports.at(-1).data));
  const { dir, result, mcp } = savedScope(t, input, answer);
  const good = result();
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stderr, /Rechecked all 12 saved receipts/);
  assert.match(good.stderr, /Rechecked all 9 scope receipts/);
  assert.match(good.stdout, /visible 2\/3\s+only 3\/3/);
  const stdio = mcp();
  assert.equal(stdio.status, 0, stdio.stderr);
  assert.ok(stdio.stdout.startsWith(good.stdout));
  assert.match(stdio.stdout, /MCP 0\.2\.4 over stdio matched/);
  assert.equal(result(answer.digest).status, 2);
  writeFileSync(join(dir, 'scope/visible-3-2.json'), 'private error');
  const wrong = mcp();
  assert.equal(wrong.status, 2);
  assert.doesNotMatch(wrong.stdout + wrong.stderr, /private error|blank advances|scope test /);
  const bad = result();
  assert.equal(bad.status, 2);
  assert.doesNotMatch(bad.stdout + bad.stderr, /private error|blank advances|scope test /);
});

test('the two-pack comparison requires every new result and the intended public source pair', async () => {
  const input = crossing();
  input.questions.maxExcerptBytes = 312;
  const held = (await execute(input)).answer;
  assert.equal(held.deferred, true);
  assert.equal(held.scope, undefined);
  assert.ok(held.exports.every(e => e.name.startsWith('run/')));
  const regular = crossing();
  regular.questions.cases[2].query = 'quokka';
  const both = (await execute(regular)).answer;
  assert.deepEqual(both.scope.checks.map(c => c.passed), [3, 3]);
  assert.deepEqual(both.companionHits, []);
  const wrong = crossing();
  wrong.other = wrong.image;
  const denied = (await execute(wrong)).answer;
  assert.ok(denied.error && !denied.scope && !denied.exports);
  const privatePlan = custom('private copy', [{ quote: 'copy' }], 'private');
  privatePlan.other = input.other;
  const refused = (await execute(privatePlan)).answer;
  assert.ok(refused.error && !refused.scope && !refused.exports);
  assert.doesNotMatch(JSON.stringify(refused), /private copy/);
});

test('the full rule arrives fourth, although it ranks second in its own image', async (t) => {
  const input = sample('sheet');
  input.other = sample('windows').image;
  input.strict = true;
  input.questions.after = 2;
  input.questions.cases[2].query = 'CRLF fixtures?';
  const { answer, ticks } = await execute(input);
  assert.equal(answer.error, undefined);
  assert.ok(answer.report.accepted);
  assert.equal(answer.report.searches, 18);
  assert.equal(ticks.length, 24);
  const [wide, alone] = answer.scope.checks;
  assert.deepEqual(wide.rows.map(row => row.ok), [false, true, false]);
  assert.equal(alone.passed, 3);
  assert.equal(answer.scope.target, 'slate');
  assert.deepEqual(wide.rows[0].positions, ['skills', 'skills', 'slate', 'slate']);
  assert.deepEqual(wide.rows[0].ranks, [4]);
  assert.deepEqual(wide.rows[0].sourceRanks, [2]);
  assert.deepEqual(wide.rows[0].issues, [{ item: 1, reason: 'late', missing: 0 }]);
  assert.deepEqual(alone.rows[0].ranks, [2]);
  assert.deepEqual(wide.rows[2].sources.map(s => s.hits), [2, 0]);
  assert.deepEqual(alone.rows[2].sources.map(s => s.hits), [0]);
  const { dir, result, mcp } = savedScope(t, input, answer);
  const good = result();
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /visible 1\/3\s+only 3\/3/);
  const stdio = mcp();
  assert.equal(stdio.status, 0, stdio.stderr);
  assert.ok(stdio.stdout.startsWith(good.stdout));
  assert.equal(mcp(answer.digest).status, 2);
  // Even with a new digest, a stale rank cannot agree with a fresh search.
  wide.rows[0].ranks = [2];
  const altered = Buffer.from(JSON.stringify(answer.scope));
  writeFileSync(join(dir, 'scope/report.json'), altered);
  assert.equal(result(sha(altered)).status, 2);
});

test('two published MCP installs use the same server version and different Tools readers', () => {
  const demo = spawnSync(process.execPath, [join(here, 'proof.mjs'), 'scopes'], {
    cwd: here, encoding: 'utf8', timeout: 120000, windowsHide: true,
  });
  assert.equal(demo.status, 0, demo.stderr);
  assert.match(demo.stdout, /MCP 0\.2\.4 over stdio/);
  assert.match(demo.stdout, /0\.2\.2 .*both packs.*rule #3.*Git hits 2.*1\/3/);
  assert.match(demo.stdout, /0\.2\.2 .*worksheet only.*rule #1.*Git hits 0.*3\/3/);
  assert.match(demo.stdout, /0\.2\.5 .*both packs.*rule #4.*Git hits 2.*1\/3/);
  assert.match(demo.stdout, /0\.2\.5 .*worksheet only.*rule #2.*Git hits 0.*3\/3/);
  assert.match(demo.stdout, /18 receipts exported, verified and cited/);
});
