// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5, mountKnowledgeImageV5 } from '@knolo/core';
import { pinPassages } from './pin-passages.mjs';

const cwd = fileURLToPath(new URL('.', import.meta.url));
const read = (path) => readFileSync(join(cwd, path));
const policy = read('policy.json');
const image = read('files.v5');
const example = () => JSON.parse(read('questions.json'));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const run = (...args) => spawnSync(process.execPath, args, { cwd, encoding: 'utf8', windowsHide: true, timeout: 60000 });
function folder(t) {
  const root = mkdtempSync(join(tmpdir(), 'approved passage '));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  return (name) => join(root, name);
}
function requirements(need, query = 'annual') {
  return { ...example(), limits: [1], before: 1, after: 1, cases: [{ id: 'PRIVATE_ID', query, need }] };
}
function pack(texts, rules = policy) {
  return createKnowledgeImageV5({
    policy: JSON.parse(rules),
    objects: texts.map((text, i) => ({ kind: 'chunk', meta: { source: 'notes-' + i }, bytes: Buffer.from(text) })),
  }).bytes;
}

test('a teacher can pin both worksheet passages without any object IDs or byte offsets', () => {
  const requests = example();
  const before = structuredClone(requests);
  const plan = pinPassages(image, policy, requests);
  assert.deepEqual(plan, JSON.parse(read('window-plan.json')));
  assert.deepEqual(requests, before);
  assert.ok(!JSON.stringify(plan).includes('paired-sites/1'));
});

test('the same sentence in two shifts needs context and only the quote counts', () => {
  const dispatch = read('receiver/dispatch.v5');
  const same = '封签完好，准予移交。';
  const find = (fields) => pinPassages(dispatch, policy, requirements([{ quote: same, ...fields }], 'dispatch'));
  assert.throws(() => find({}), /ambiguous/i);
  const morning = find({ prefix: 'A17\r\n' }).cases[0].need[0];
  const night = find({ suffix: '\r\n备注' }).cases[0].need[0];
  assert.equal(morning.objectId, night.objectId);
  assert.deepEqual([morning.start, morning.end, night.start, night.end], [51, 81, 165, 195]);
  assert.throws(() => find({ prefix: 'A17\n' }), /no exact/i);
  assert.throws(() => find({ prefix: 'A17\r\n', suffix: '\r\n备注' }), /no exact/i);
});

test('do not pick the first occurrence or join neighboring records', () => {
  const bytes = pack(['aaa', 'first', 'second', 'é or e\u0301']);
  const check = (q) => pinPassages(bytes, policy, requirements([q])).cases[0].need[0];
  assert.throws(() => check({ quote: 'aa' }), /ambiguous/i);
  assert.throws(() => check({ quote: 'firstsecond' }), /no exact/i);
  assert.throws(() => check({ quote: 'first', whole: 1 }));
  assert.throws(() => check({ quote: 'first', byRank: 0 }));
  assert.throws(() => check({ quote: 'first', byRnak: 3 }));
  assert.throws(() => check({ quote: '\ud800' }));
  const a = check({ quote: 'é' }), b = check({ quote: 'e\u0301' });
  assert.deepEqual([a.start, a.end, b.start, b.end], [0, 2, 6, 9]);
  assert.deepEqual(check({ quote: 'first', whole: true, byRank: 4 }), {
    objectId: check({ quote: 'first' }).objectId, byRank: 4,
  });
});

test('require the committed policy, query and read access before locating a passage', () => {
  const request = requirements([{ quote: 'annual' }]);
  const rules = JSON.parse(policy);
  for (const action of ['read', 'query']) {
    const limited = Buffer.from(JSON.stringify({ ...rules, rules: rules.rules.filter((r) => r.action === action) }));
    const restricted = pack(['annual'], limited);
    assert.throws(() => pinPassages(restricted, limited, request), /no exact/i);
    assert.throws(() => pinPassages(restricted, policy, request), /policy/i);
  }
  const trusted = pack(['annual']);
  assert.throws(() => pinPassages(trusted, policy, { ...request, principal: 'stranger' }));
  assert.throws(() => pinPassages(trusted, policy, { ...request, sha256: digest(trusted) }));
  assert.throws(() => pinPassages(trusted, policy, { ...request, after: 9 }));
  assert.throws(() => pinPassages(trusted, policy, { ...request, version: 2 }));
});

test('draft, inspect, confirm and run through the real readers with no overwrites', (t) => {
  const file = folder(t), out = file('plan.json'), saved = file('run');
  const args = ['pin-passages.mjs', 'files.v5', 'policy.json', 'questions.json'];
  const good = run(...args, out);
  assert.equal(good.status, 0, good.stderr);
  assert.equal(good.stdout, '');
  assert.deepEqual(JSON.parse(readFileSync(out)), JSON.parse(read('window-plan.json')));
  assert.equal(run(...args, out).status, 2);
  assert.equal(run(...args, '--check', out).status, 0);
  const result = run('read-window.mjs', 'files.v5', 'policy.json', out, '--keep', saved);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).matrix[0].lost, ['RULE']);
  const bad = JSON.parse(readFileSync(out));
  bad.cases[0].need[0].end--;
  writeFileSync(out, JSON.stringify(bad));
  assert.equal(run(...args, '--check', out).status, 2);
});

test('a failed draft discloses no quote, query, ID or path and writes nothing', (t) => {
  const file = folder(t), wanted = file('private-name.json'), dest = file('result.json');
  writeFileSync(wanted, JSON.stringify(requirements([{ quote: 'private-secret' }], 'private question')));
  const bad = run('pin-passages.mjs', 'files.v5', 'policy.json', wanted, dest);
  assert.equal(bad.status, 2);
  assert.equal(bad.stdout, '');
  assert.ok(!existsSync(dest));
  assert.match(bad.stderr, /case 1.*passage 1/i);
  assert.doesNotMatch(bad.stderr, /secret|private[- _]|[\\/]Users[\\/]|sha256-/i);
});

function probe(t, text, quote, query, cap = 100, empty = false) {
  const file = folder(t), bytes = pack([text]), input = file('image.v5'), planFile = file('note.json');
  writeFileSync(input, bytes);
  const plan = pinPassages(bytes, policy, {
    ...requirements(empty ? 'empty' : [{ quote }], query), maxExcerptBytes: cap,
  });
  writeFileSync(planFile, JSON.stringify(plan));
  const args = ['read-window.mjs', input, 'policy.json', planFile];
  return { file, args, plan, planFile };
}

test('a verified receipt cannot hide the missing leading three bytes', (t) => {
  const { args, file } = probe(t, '\ufeffAnnual private renewal', 'Annual', 'annual');
  const result = run(...args, '--keep', file('results'));
  assert.equal(result.status, 2);
  assert.match(result.stderr, /0\.2\.2.*BOM/i);
  assert.equal(result.stdout, '');
  assert.doesNotMatch(result.stderr, /annual|private|renewal|PRIVATE_ID/i);
  assert.ok(!existsSync(file('results')));
});

test('a first UTF-8 character wider than the limit gets a safe recovery hint', (t) => {
  const { args, plan, planFile } = probe(t, '雪 annual', 'annual', 'annual', 2);
  const short = run(...args);
  assert.equal(short.status, 2);
  assert.match(short.stderr, /maxExcerptBytes/);
  assert.doesNotMatch(short.stderr, /雪|annual|PRIVATE_ID/);
  plan.maxExcerptBytes = 3;
  writeFileSync(planFile, JSON.stringify(plan));
  const measured = run(...args);
  assert.equal(measured.status, 1, measured.stderr);
  assert.equal(JSON.parse(measured.stdout).runs[0].rows[0].issues[0].reason, 'short');
});

test('a query stripped of all terms cannot certify a no-hit control', (t) => {
  const { args, plan, planFile } = probe(t, 'Refunds within 14 days.', '', '14', 128, true);
  const dropped = run(...args);
  assert.equal(dropped.status, 2);
  assert.equal(dropped.stdout, '');
  assert.match(dropped.stderr, /no searchable terms/i);
  plan.cases[0].query = '"14"';
  writeFileSync(planFile, JSON.stringify(plan));
  const matched = run(...args);
  assert.equal(matched.status, 1, matched.stderr);
  assert.equal(JSON.parse(matched.stdout).runs[0].rows[0].hits, 1);
});

test('distinguish storage and recheck errors without copying private values', (t) => {
  const { args, file } = probe(t, 'Annual private renewal', 'Annual', 'annual');
  const saved = file('private folder');
  const kept = run(...args, '--keep', saved, '--require-all');
  assert.equal(kept.status, 0, kept.stderr);
  const hash = digest(readFileSync(join(saved, 'report.json')));
  const bad = run(...args, '--keep', saved);
  assert.match(bad.stderr, /new directory/i);
  assert.match(run(...args, '--recheck', saved, '0'.repeat(64)).stderr, /digest/i);
  assert.match(run(...args, '--recheck', saved, hash).stderr, /--require-all/);
  assert.doesNotMatch(bad.stderr, /private|annual/i);
});

test('prepare one working baseline for a specified adapter after exact recheck', (t) => {
  const file = folder(t), archive = file('approved'), review = file('selected.json');
  const args = ['read-window.mjs', 'files.v5', 'policy.json', 'window-plan.json'];
  const first = run(...args, '--keep', archive);
  assert.equal(first.status, 0, first.stderr);
  const saved = readFileSync(join(archive, 'report.json'));
  const check = ['--recheck', archive, digest(saved)];
  const handed = run(...args, ...check, '--review', '1', 'mcp', review);
  assert.equal(handed.status, 0, handed.stderr);
  assert.equal(handed.stdout, saved.toString());
  const old = JSON.parse(saved).runs.find((r) => r.side === 'before' && r.limit === 1);
  const plan = JSON.parse(read('window-plan.json'));
  const draft = JSON.parse(readFileSync(review));
  assert.deepEqual(draft, {
    host: 'mcp', mount: plan.imageId, bundleSha256: old.rows[0].bundleSha256,
    limit: 2, need: plan.cases[0].need,
  });
  assert.equal(draft.bundleSha256, 'sha256-' + digest(readFileSync(join(archive, 'before-1-1.json'))));
  assert.match(handed.stderr, /before-1-1\.json/);
  assert.equal(run(...args, ...check, '--review', '1', 'ai-sdk', review).status, 2);
  assert.deepEqual(JSON.parse(readFileSync(review)), draft);
  for (const invalid of [
    ['--review', '1', 'mcp'],
    [...check, '--review', '1', 'unknown'],
    [...check, '--review', '3', 'mcp'],
    [...check, '--review', '0', 'mcp'],
    [...check, '--review', '10', 'mcp'],
    ['--recheck', archive, 'f'.repeat(64), '--review', '1', 'mcp'],
  ]) {
    const dest = file('invalid.json');
    const rejected = run(...args, ...invalid, dest);
    assert.equal(rejected.status, 2);
    assert.equal(rejected.stdout, '');
    assert.ok(!existsSync(dest));
  }
});

test('a review identifies a regression without turning it into a pass', (t) => {
  const file = folder(t), destination = file('plan.json'), archive = file('saved');
  const plan = JSON.parse(read('window-plan.json'));
  plan.after = 1;
  writeFileSync(destination, JSON.stringify(plan));
  const args = ['read-window.mjs', 'files.v5', 'policy.json', destination];
  const first = run(...args, '--keep', archive);
  assert.equal(first.status, 1, first.stderr);
  const check = ['--recheck', archive, digest(readFileSync(join(archive, 'report.json')))];
  const draft = file('actual.json');
  const result = run(...args, ...check, '--review', '1', 'openai-agents', draft);
  assert.equal(result.status, 1, result.stderr);
  assert.equal(JSON.parse(result.stdout).accepted, false);
  assert.equal(JSON.parse(readFileSync(draft)).limit, 1);
  // The last export is unrelated to the chosen hit. It must still verify.
  writeFileSync(join(archive, 'after-3-3.json'), 'changed');
  const rejected = file('refused.json');
  assert.equal(run(...args, ...check, '--review', '1', 'mcp', rejected).status, 2);
  assert.ok(!existsSync(rejected));
});

test('keep leading bytes and complete characters when resolving overlapping context', () => {
  const bytes = pack(['\ufeff甲😀\r\n第二行🙂abcabcab']);
  const find = (fields) => pinPassages(bytes, policy, requirements([fields])).cases[0].need[0];
  assert.deepEqual([find({ quote: '😀' }).start, find({ quote: '😀' }).end], [6, 10]);
  assert.equal(find({ quote: '第二行', prefix: '😀\r\n', suffix: '🙂' }).start, 12);
  assert.throws(() => find({ quote: 'abcab' }), /ambiguous/i);
  assert.equal(find({ quote: 'abcab', prefix: '🙂' }).end, 30);
});

test('an option is never a plan filename and non-canonical questions do not leak into diagnostics', (t) => {
  const file = folder(t);
  const cli = (...args) => spawnSync(process.execPath, [
    join(cwd, 'pin-passages.mjs'), join(cwd, 'files.v5'), join(cwd, 'policy.json'), ...args,
  ], { cwd: file('.'), encoding: 'utf8', windowsHide: true, timeout: 60000 });
  assert.equal(cli(join(cwd, 'questions.json'), '--help').status, 2);
  assert.ok(!existsSync(file('--help')));
  assert.equal(cli(join(cwd, 'questions.json'), '--check', '--help').status, 2);
  const invalid = example();
  invalid.cases[1].query = 'unpublished question？';
  writeFileSync(file('question.json'), JSON.stringify(invalid));
  const ret = cli(file('question.json'), 'plan.json');
  assert.equal(ret.status, 2);
  assert.equal(ret.stdout, '');
  assert.match(ret.stderr, /case 2.*NFKC/i);
  assert.doesNotMatch(ret.stderr, /unpublished|PAUSE/);
  assert.ok(!existsSync(file('plan.json')));
});

test('the native reader also rejects a hand-written plan without read access', (t) => {
  const file = folder(t), rules = JSON.parse(policy);
  rules.rules = rules.rules.filter((r) => r.action === 'query');
  const limited = Buffer.from(JSON.stringify(rules));
  const bytes = pack(['annual report'], limited);
  const mounted = mountKnowledgeImageV5(bytes);
  const need = [{ objectId: mounted.objects.find((o) => o.kind === 'chunk').id }];
  const task = {
    ...requirements(need), sha256: digest(bytes), policySha256: digest(limited), stateRoot: mounted.stateRoot,
  };
  writeFileSync(file('image.v5'), bytes);
  writeFileSync(file('limited.json'), limited);
  writeFileSync(file('plan.json'), JSON.stringify(task));
  const ret = run('read-window.mjs', file('image.v5'), file('limited.json'), file('plan.json'), '--keep', file('run'));
  assert.equal(ret.status, 2);
  assert.equal(ret.stdout, '');
  assert.match(ret.stderr, /query and read/);
  assert.doesNotMatch(ret.stderr, /annual|report\.json|PRIVATE_ID/);
  assert.ok(!existsSync(file('run')));
});

test('two equal totals hide an exchanged Windows question and a one-byte boundary', (t) => {
  const file = folder(t);
  const fixture = read('windows.v5');
  assert.equal(digest(fixture), '1be1d3583d0fc9fbb7d34923d611a2a752edf2600672b55b3746b991a5edf501');
  const draft = pinPassages(fixture, policy, JSON.parse(read('windows-questions.json')));
  const measure = (after, maxExcerptBytes) => {
    writeFileSync(file('plan.json'), JSON.stringify({ ...draft, after, maxExcerptBytes }));
    const r = run('read-window.mjs', 'windows.v5', 'policy.json', file('plan.json'));
    assert.ok(r.status === 0 || r.status === 1, r.stderr);
    return JSON.parse(r.stdout);
  };
  const one = measure(1, 640);
  assert.equal(one.accepted, false);
  assert.equal(one.firstPassing, 2);
  assert.equal(one.selected.newPass, 2);
  assert.equal(one.selected.oldPass, 2);
  assert.deepEqual(one.selected.lost, ['WORKTREE']);
  assert.deepEqual(one.selected.gained, ['GIT']);
  const short = measure(2, 312);
  assert.equal(short.runs.at(-1).rows[0].issues[0].missing, 1);
  const exact = measure(2, 313);
  assert.equal(exact.runs.at(-1).rows[0].ok, true);
  assert.deepEqual(exact.runs.at(-1).rows[0].ranks, [2]);
});
