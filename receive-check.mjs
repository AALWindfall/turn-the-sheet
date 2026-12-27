// SPDX-License-Identifier: Apache-2.0
// These fixtures exercise the same CLI a second operator runs. Use a trusted
// checkout of the Knolo example specified in RECEIVE.md. No keys or model.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { withReviewed } from './live-readers.mjs';

const src = (name) => fileURLToPath(new URL(name, import.meta.url));
const data = (p) => JSON.parse(readFileSync(p, 'utf8'));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const [root, host = 'mcp'] = process.argv.slice(2);
assert.ok(root && process.argv.length <= 4, 'Use node receive-check.mjs CORE [HOST]');
assert.ok(['mcp', 'ai-sdk', 'mastra', 'openai-agents'].includes(host));
const core = resolve(root);

function example(t, { teacher = false, other = true, cap = teacher ? 1200 : 640, limit = 2, strict = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'sheet-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const call = (file, args, expected = 0) => {
    const result = spawnSync(process.execPath, [src(file), ...args], {
      encoding: 'utf8', cwd: dir, windowsHide: true, timeout: 180000, maxBuffer: 16 * 1024 * 1024,
    });
    assert.ifError(result.error);
    assert.equal(result.status, expected, result.stderr);
    return result;
  };
  const path = (...s) => join(dir, ...s);
  const save = (n, value) => writeFileSync(path(n), value, { flag: 'wx' });
  const q = data(src(teacher ? 'questions.json' : 'windows-questions.json'));
  if (other) q.cases[2].query = teacher ? 'CRLF fixtures?' : 'blank advances width';
  if (cap === 200) q.cases[0].need[0] = { quote: 'A Windows contributor with the Git for Windows default' };
  q.after = limit;
  q.maxExcerptBytes = cap;
  save('questions.json', JSON.stringify(q));
  save('image.v5', readFileSync(src(teacher ? 'files.v5' : 'windows.v5')));
  save('policy.json', readFileSync(src('policy.json')));
  call('pin-passages.mjs', ['image.v5', 'policy.json', 'questions.json', 'plan.json']);
  call('read-window.mjs', ['image.v5', 'policy.json', 'plan.json', '--keep', 'run',
    ...(strict ? ['--require-all'] : [])], limit === 1 ? 1 : 0);
  const digest = hash(readFileSync(path('run/report.json')));
  const config = (name = 'both.json', size = 640, count = 2) =>
    call('lab-config.mjs', ['both', String(count), String(size), name]);
  config('both.json', teacher ? 1200 : 640);
  const before = ['both.json', 'questions.json', 'plan.json', 'image.v5', 'policy.json',
    ...readdirSync(path('run')).map(n => 'run/' + n)].map(n => [n, hash(readFileSync(path(n)))]);
  const run = (out, code, scope, cfg = 'both.json', pin = digest) => {
    const r = call('receive.mjs', ['.', pin, core, host, cfg, out, ...scope], code);
    assert.doesNotMatch(r.stdout + r.stderr, /CRLF|change fixtures|blank advances|quokka|private-item|sheet-test-/);
    if (code === 2 && out === 'occupied') return r;
    if (code === 2 || !existsSync(path(out))) {
      assert.ok(code !== 0 && !existsSync(path(out)));
      return r;
    }
    if (teacher && code === 1)
      assert.match(r.stdout, /too-late at #4 \(#2 in source\) \(0 B missing\)/);
    const bytes = readFileSync(path(out, 'report.json'));
    const report = JSON.parse(bytes);
    assert.equal(hash(bytes), r.stderr.match(/Host report SHA-256 ([0-9a-f]{64})/)[1]);
    assert.equal(report.configSha256, hash(readFileSync(path(cfg))));
    assert.equal(report.approvedSha256, digest);
    assert.equal(report.host, host);
    assert.equal(report.accepted, code === 0);
    assert.equal(report.rows.length, 3);
    assert.ok(!existsSync(path(cfg + '.audit')));
    for (const [name, value] of before) assert.equal(hash(readFileSync(path(name))), value);
    return report;
  };
  return { path, config, run, save, digest };
}
const both = ['--visible', 'skills', 'slate'];
const only = ['--only', 'skills'];

test('two passing text questions cannot hide an unexpected hit on a different mount', async (t) => {
  const { path, run } = example(t, { strict: true });
  const wide = run('wide', 1, both);
  const narrow = run('narrow', 0, only);
  assert.deepEqual(wide.rows.map(r => r.passed), [true, true, false]);
  assert.equal(wide.rows[1].gained, true);
  assert.equal(wide.rows[2].control, true);
  assert.deepEqual(wide.rows[2].sources.map(s => s.hits), [0, 1]);
  assert.deepEqual(narrow.rows[2].sources.map(s => s.hits), [0]);
  assert.equal(narrow.passed, 3);
  for (const [key, result, sources] of [['wide', wide, 2], ['narrow', narrow, 1]]) {
    assert.equal(readdirSync(path(key)).length, 1 + 3 * sources);
    for (const [i, row] of result.rows.entries()) {
      assert.equal(row.baseline, 'sha256-' + hash(readFileSync(path('run/after-2-' + (i + 1) + '.json'))));
      assert.equal(row.sources.length, sources);
      for (const [j, s] of row.sources.entries()) {
        assert.equal(s.file, 'receipt-' + (i + 1) + '-' + (j + 1) + '.json');
        const bytes = readFileSync(path(key, s.file));
        assert.equal(s.bundleSha256, 'sha256-' + hash(bytes));
        await withReviewed(readFileSync(src(j ? 'files.v5' : 'windows.v5')), bytes, (_dir, ref) => {
          assert.equal(ref.note.receipt.imageId, j ? 'slate' : 'skills');
          assert.equal(ref.note.receipt.hitCount, s.hits);
          assert.equal(ref.note.receipt.receiptId, s.receiptId);
        });
      }
    }
  }
});

test('limits are those of the receiver, and a real control can stay empty on both packs', (t) => {
  const { config, run } = example(t, { other: false });
  const ok = run('normal', 0, both);
  assert.deepEqual(ok.rows[2].sources.map(s => s.hits), [0, 0]);
  config('short.json', 312);
  config('exact.json', 313);
  config('clamp.json', 640, 1);
  const short = run('short', 1, only, 'short.json');
  assert.equal(short.rows[0].ranges[0].missingBytes, 1);
  assert.equal(run('enough', 0, only, 'exact.json').rows[0].ranges[0].receivedEnd, 313);
  assert.equal(run('limited', 1, only, 'clamp.json').rows[0].ranges[0].status, 'absent');
});

test('even a valid retention decision cannot hand off an incomplete new plan', (t) => {
  const { path, run } = example(t, { cap: 200 });
  const original = data(path('run/report.json'));
  assert.equal(original.accepted, true);
  assert.ok(original.selected.unmet.length);
  assert.match(run('no-result', 1, only).stderr, /incomplete/i);
  assert.ok(!existsSync(path('no-result')));
});

test('a recorded loss stops before any host result', (t) => {
  const { path, run } = example(t, { limit: 1 });
  assert.match(run('held', 1, both).stderr, /incomplete|held/i);
  assert.ok(!existsSync(path('held')));
});

test('refuse changes in scope, original evidence, approved bytes or target config', (t) => {
  const { path, run, save } = example(t);
  run('ambiguous', 2, []);
  run('order', 2, ['--visible', 'slate', 'skills']);
  run('duplicate', 2, ['--only', 'skills', 'skills']);
  run('missing', 2, ['--only', 'slate']);
  run('pin', 2, only, 'both.json', '0'.repeat(64));
  const cfg = data(path('both.json'));
  cfg.mounts[0].principal = 'private-item';
  save('bad.json', JSON.stringify(cfg));
  run('principal', 2, only, 'bad.json');
  save('occupied', 'do not overwrite');
  run('occupied', 2, only);
  const p = path('questions.json');
  const q = data(p), old = readFileSync(p);
  q.cases[2].query = 'private-item';
  writeFileSync(p, JSON.stringify(q));
  run('changed', 2, only);
  writeFileSync(p, old);
  writeFileSync(path('run/before-1-2.json'), '{}');
  run('earlier', 2, only);
  assert.equal(readFileSync(path('occupied'), 'utf8'), 'do not overwrite');
});

test('the worksheet rule misses the reading limit and the Windows pack answers the control', (t) => {
  const { run } = example(t, { teacher: true, strict: true });
  const wide = run('all', 1, both);
  const one = run('sheet', 0, ['--only', 'slate']);
  assert.deepEqual(wide.rows.map(row => row.passed), [false, true, false]);
  const [rule] = wide.rows[0].ranges;
  assert.deepEqual([rule.status, rule.missingBytes, rule.rank, rule.mountRank], ['too-late', 0, 4, 2]);
  assert.deepEqual(wide.rows[2].sources.map(s => s.hits), [2, 0]);
  assert.equal(one.rows[0].ranges[0].rank, 2);
  assert.deepEqual(one.rows[2].sources.map(s => s.hits), [0]);
  assert.equal(one.passed, 3);
});
