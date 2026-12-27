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
