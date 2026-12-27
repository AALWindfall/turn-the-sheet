// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import { citeReceiptBundle } from './study/node_modules/@knolo/tools/dist/index.js';
import { measurement } from './order.mjs';

const hash = b => createHash('sha256').update(b).digest('hex');
const source = n => fileURLToPath(new URL(n, import.meta.url));
const bytes = readFileSync;
function directory(t) {
  const dir = mkdtempSync(join(tmpdir(), 'order-demo-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const path = (...parts) => join(dir, ...parts);
  const write = (name, data) => writeFileSync(path(name), data, { flag: 'wx', mode: 0o600 });
  function run(script, args, code) {
    const child = spawnSync(process.execPath, [source(script), ...args], {
      encoding: 'utf8', cwd: dir, timeout: 240000, maxBuffer: 32 * 1024 * 1024, windowsHide: true,
    });
    assert.ifError(child.error);
    assert.equal(child.status, code, child.stderr);
    return child.stdout + child.stderr;
  }
  const order = (args, code) => {
    const log = run('proof.mjs', ['order', ...args], code);
    assert.doesNotMatch(log, /midnight|AZURE-41|waybill|dispatch|order-demo-|SENTINEL|quokka/i);
    return log;
  };
  return { path, write, run, order };
}
const principal = 'group:dispatch';
const policy = who => ({
  version: 1, default: 'deny',
  rules: ['query', 'read'].map(action => ({ effect: 'allow', action, principal: who, kind: 'chunk' })),
});
const pack = (s, who = principal) => Buffer.from(createKnowledgeImageV5({
  policy: policy(who), objects: [{ kind: 'chunk', meta: { source: 'dispatch' }, bytes: Buffer.from(s) }],
}).bytes);

function example(t, { imageId = 'desk-az', control = 'waybill', incomplete = false } = {}) {
  const f = directory(t);
  const a = pack('Dispatch gate: midnight crates\r\nRequired seal is AZURE-41.\r\nSENTINEL');
  const b = pack('Midnight crates at bays 12 and 14. Returns need an amber waybill.');
  const q = {
    version: 1, imageId, principal, maxExcerptBytes: 256, limits: [1], before: 1, after: 1,
    cases: [
      { id: 'Q1', query: 'midnight crates', need: [{ quote: 'Required seal is AZURE-41.', byRank: 1 }] },
      { id: 'Q2', query: incomplete ? 'crates' : control, need: 'empty' },
      { id: 'Q3', query: 'quokka', need: 'empty' },
    ],
  };
  f.write('image.v5', a);
  f.write('companion.v5', b);
  f.write('policy.json', JSON.stringify(policy(principal)));
  f.write('questions.json', JSON.stringify(q));
  f.run('pin-passages.mjs', ['image.v5', 'policy.json', 'questions.json', 'plan.json'], 0);
  f.run('read-window.mjs', ['image.v5', 'policy.json', 'plan.json', '--keep', 'run', '--require-all'],
    incomplete ? 1 : 0);
  const digest = hash(bytes(f.path('run', 'report.json')));
  const args = ['.', digest, 'companion.v5', hash(b), 'freight'];
  return { ...f, args, images: new Map([[imageId, a], ['freight', b]]) };
}

// Reopen saved files independently, including all zero-hit sources.
function evidence(path, images, expected, log) {
  const report = bytes(path('out', 'report.json'));
  assert.ok(log.includes(hash(report)));
  const { receipts, rows } = JSON.parse(report);
  assert.equal(receipts, expected);
  assert.equal(readdirSync(path('out')).length, expected + (expected === 400 ? 2 : 1));
  const ids = new Set();
  for (const row of rows) {
    for (const trial of Object.values(row)) {
      for (const s of trial.sources) {
        const current = bytes(path('out', s.file));
        assert.equal('sha256-' + hash(current), s.bundleSha256);
        const bundle = JSON.parse(current);
        assert.ok(!ids.has(s.receiptId));
        ids.add(s.receiptId);
        assert.equal(bundle.receipt.receiptId, s.receiptId);
        assert.equal(bundle.receipt.imageId, s.imageId);
        assert.equal(bundle.receipt.hitCount, s.hits);
        assert.ok(!('caller' in bundle.receipt));
        assert.ok(!current.includes('SENTINEL'));
        const { report: r, answer } = citeReceiptBundle(bundle, images.get(s.imageId), current);
        assert.ok(r.ok && r.redactedCaller && r.decision === 'allow');
        assert.equal(answer.bundleSha256, s.bundleSha256);
      }
    }
  }
  assert.equal(ids.size, expected);
  return rows;
}

test('a matching object from a companion cannot satisfy the target or hide its rank', () => {
  const span = { objectId: 'a', start: 0, end: 3, byRank: 1 };
  const outside = { ...span, imageId: 'other' };
  const inside = { ...span, imageId: 'target' };
  const measure = (...hits) => measurement({ need: [span] }, hits, 'target');
  assert.equal(measure(outside).issues[0].reason, 'absent');
  const got = measure(outside, inside);
  assert.deepEqual(got.ranks, [2]);
  assert.deepEqual(got.sourceRanks, [1]);
  assert.deepEqual(got.issues, [{ item: 1, reason: 'late', missing: 0 }]);
  assert.equal(measure(inside, outside).ok, true);
  assert.equal(measure({ ...inside, end: 2 }).issues[0].missing, 1);
  assert.equal(measurement({ need: 'empty' }, [outside], 'target').ok, false);
});

test('private packs: changing priority fixes rank but leaves a new control hit', t => {
  const { args, images, path, order } = example(t, { imageId: 'x'.repeat(80) });
  const log = order([...args, '--receipts', 'out'], 1);
  assert.match(log, /alone 3\/3 .*other first 1\/3 .*target first 2\/3/);
  assert.match(log, /Case 1 .*passage 1 late #2/);
  assert.match(log, /Case 2 .*unexpected hit .*unexpected hit .*target alone: pass/);
  const rows = evidence(path, images, 21, log);
  assert.equal(rows[0].targetFirst.ok, true);
  assert.equal(rows[1].targetFirst.ok, false);
  const first = bytes(path('out', 'report.json'));
  order([...args, '--receipts', 'out'], 2);
  assert.deepEqual(bytes(path('out', 'report.json')), first);
});

test('a quiet companion preserves all three checks, with no extra output directory', t => {
  const { order, path, args, write } = example(t);
  const b = pack('Snowfall in winter.');
  write('quiet.v5', b);
  const log = order([...args.slice(0, 2), 'quiet.v5', hash(b), 'forecast'], 0);
  assert.match(log, /PASS 3\/3/);
  assert.equal(existsSync(path('out')), false);
  assert.equal(existsSync(path('audit')), false);
});

test('a wrong approval, pin, ID, policy or repeated image stops before saving', t => {
  const { args, order, path, write } = example(t);
  const other = pack('Unrelated', 'other:principal');
  write('different.v5', other);
  const wrong = '0'.repeat(64);
  for (const options of [
    ['.', wrong, ...args.slice(2)], [...args.slice(0, 3), wrong, 'other'],
    [...args.slice(0, 4), 'desk-az'], [...args.slice(0, 4), '../other'],
    [...args.slice(0, 2), 'different.v5', hash(other), 'other'],
    [...args.slice(0, 2), 'image.v5', hash(bytes(path('image.v5'))), 'other'],
  ]) {
    order([...options, '--receipts', 'out'], 2);
    assert.equal(existsSync(path('out')), false);
  }
});

test('incomplete approved plan and excessive case count stop before order trials', t => {
  const { args, order, path } = example(t, { incomplete: true });
  assert.match(order([...args, '--receipts', 'out'], 1), /No order trials/);
  assert.equal(existsSync(path('out')), false);
  const plan = JSON.parse(bytes(path('plan.json')));
  plan.cases = Array(7).fill(plan.cases[0]);
  writeFileSync(path('plan.json'), JSON.stringify(plan));
  assert.match(order([...args, '--receipts', 'out'], 2), /six cases/);
  assert.equal(existsSync(path('out')), false);
});

test('all 50 public labels and every saved source survive a real stdio round trip', t => {
  const { order, path } = directory(t);
  const log = order(['--receipts', 'out'], 0);
  assert.match(log, /alone 39\/50 .*other first 10\/50 .*target first 39\/50/);
  const study = bytes(path('out', 'mount-study.json'));
  assert.deepEqual(study, bytes(source('mount-study.json')));
  assert.ok(log.includes(hash(study)));
  const images = new Map([['files', bytes(source('changeproof.v5'))], ['skills', bytes(source('windows.v5'))]]);
  const rows = evidence(path, images, 400, log);
  assert.equal(rows.filter(r => r.alone.ok && !r.visible.ok).length, 29);
  assert.equal(rows.filter(r => !r.alone.ok && r.visible.ok).length, 0);
  assert.equal(rows.filter(r => r.alone.control && r.alone.ok).length, 4);
  assert.equal(rows.filter(r => r.alone.control && r.alone.ok !== r.visible.ok).length, 0);
  assert.deepEqual(rows[21].otherFirst.ranks, [7]);
  assert.deepEqual(rows[21].targetFirst.ranks, [1]);
  assert.equal(rows[21].otherFirst.issues[0].missing, 0);
  assert.deepEqual(rows[2].visible.ranks, [9]);
});
