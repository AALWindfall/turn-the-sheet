// SPDX-License-Identifier: Apache-2.0
// Cross the actual CLI boundary. The host tests cover byte limits and individual fields.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { KnoloOpenClawService } from '@knolo/tools';
import { compareVerified, checkBaseline, coverageVerified } from './host.mjs';
import { summarize } from './wording.mjs';
import { codexSession } from './codex-session.mjs';

test('count retry traffic once and keep unsupported requests out of the coverage score', () => {
  const short = { cards: ['spots'], bytes: 256, rank: null };
  const full = { cards: ['spots'], bytes: 1346, rank: 1 };
  const wide = { cards: ['blank', 'spots'], bytes: 2548, rank: 2 };
  const rows = [
    { need: 'spots', first: short, retry: full, wide, direct: full },
    { need: 'spots', first: full, wide, direct: full },
    { need: null, first: short },
    { need: null, first: { cards: [], bytes: 0, rank: null } },
  ];
  assert.deepEqual(summarize(rows), {
    first: { calls: 2, entries: 2, bytes: 1602, covered: 1 },
    wider: { calls: 2, entries: 4, bytes: 5096, covered: 2 },
    withRetry: { calls: 3, entries: 3, bytes: 2948, covered: 2 },
    direct: { calls: 2, entries: 2, bytes: 2692, covered: 2 },
    unsupported: { calls: 2, entries: 1, bytes: 256, nonempty: 1 },
  });
  rows[0].retry = short;
  assert.equal(summarize(rows).withRetry.covered, 1);
});

test('the optional Codex transport requires an explicit local executable', () => {
  for (const file of ['codex', './codex', process.execPath, fileURLToPath(import.meta.url)])
    assert.throws(() => codexSession(file, {}), /absolute path to a trusted Codex/);
});

test('two distinct app-server exports agree about an unrelated card and the retry covers the required card', () => {
  const read = (file) => readFileSync(new URL(file, import.meta.url));
  const image = read('../files.v5'),
    required = read('../receipt-drift.json');
  const a = read('phrase-0.2.2.json'),
    b = read('phrase-0.2.5.json');
  assert.notEqual(JSON.parse(a).receipt.receiptId, JSON.parse(b).receipt.receiptId);
  assert.ok(checkBaseline(compareVerified(image, a, b)).pass);
  for (const receipt of [a, b]) {
    assert.equal(coverageVerified(image, required, receipt).firstGap.reason, 'missing-object');
  }
  assert.equal(coverageVerified(image, required, read('retry-0.2.5.json')).covered, true);
});

test('file commands and the host agree on data, warnings, refusals and private output', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo accept-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const path = (name) => fileURLToPath(new URL(name, import.meta.url));
  const cli = fileURLToPath(new URL('bin/knolo.mjs', import.meta.resolve('@knolo/cli/package.json')));
  const pack = path('../files.v5'),
    image = readFileSync(pack),
    policyPath = path('../policy.json');
  const env = { HOME: dir, USERPROFILE: dir, TEMP: dir, TMP: dir, TMPDIR: dir };
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  function run(exit, ...args) {
    const r = spawnSync(process.execPath, args, {
      cwd: dir,
      env,
      encoding: 'utf8',
      timeout: 45000,
      windowsHide: true,
    });
    assert.equal(r.status, exit, r.error?.message ?? r.stderr);
    if (exit !== 2) assert.equal(r.stderr, '');
    return r;
  }

  // One positive hit under both limits. Export the same read with two labels.
  const { sha256, stateRoot } = JSON.parse(readFileSync(path('../pin.json')));
  const service = await KnoloOpenClawService.create({
    mounts: [
      { id: 'slate', path: pack, sha256, stateRoot, policyPath, principal: 'box:reader', agents: ['reader'] },
    ],
    auditDir: dir,
  });
  const search = async (limit) =>
    (await service.search({ query: 'paired observation', limit }, { agentId: 'reader' })).receipts[0].receiptId;
  const id = await search(1);
  function save(receipt, label) {
    const file = join(dir, 'private-' + receipt + '-' + label + '.json');
    const flags = label ? ['--redact', '--pack-ref', 'example/guide@' + label] : [];
    run(
      0,
      cli,
      'receipt',
      'export',
      receipt,
      '--audit-dir',
      dir,
      '--policy',
      policyPath,
      '--out',
      file,
      ...flags
    );
    return file;
  }
  const before = save(id, '1.0'),
    after = save(await search(2), '1.0'),
    renamed = save(id, '2.0');
  const bad = save(id, '');
  const left = path('tools-0.2.2.json'),
    right = path('tools-0.2.5.json');
  for (const [ref, candidate, args, exit] of [
    [left, right, [], 1],
    [left, path('short-0.2.5.json'), ['1', '1037', '1200'], 0],
    [before, renamed, [], 1],
    [left, right, ['1', '0', '1347'], 2],
    [left, left, ['1', '01', '2'], 2],
    [left, bad, [], 2],
  ]) {
    const check = run(exit, path('../proof.mjs'), 'coverage', pack, ref, candidate, ...args);
    assert.doesNotMatch(
      check.stdout + check.stderr,
      /example\/guide|box:reader|paired observation|private-|qr_[0-9a-f]{24}/
    );
    if (exit === 2) {
      assert.equal(check.stdout, '');
      continue;
    }
    const [entry, start, end] = args.map(Number);
    assert.deepEqual(
      JSON.parse(check.stdout),
      coverageVerified(
        image,
        readFileSync(ref),
        readFileSync(candidate),
        args.length ? { entry, start, end } : undefined
      )
    );
  }
  for (const [command, a, b, status, exit] of [
    ['baseline', before, before, 'same-read', 0],
    ['baseline', before, after, 'review-plan', 0],
    ['baseline', before, renamed, 'different-context', 1],
    ['compare', before, path('short-0.2.5.json'), 'different-context', 0],
    ['compare', left, right, 'review-return', 0],
    ['baseline', left, right, 'review-return', 1],
    ['compare', bad, before, 'invalid', 2],
    ['baseline', bad, before, 'invalid', 2],
  ]) {
    const raw = [readFileSync(a), readFileSync(b)];
    const { stdout, stderr } = run(exit, path('../proof.mjs'), command, pack, a, b);
    for (const bytes of raw) {
      const { principal, receipt: r } = JSON.parse(bytes);
      for (const text of [
        'private-',
        'example/guide',
        'knolo accept-',
        principal,
        r.query,
        r.receiptId,
        r.imageId,
      ])
        assert.ok(!(stdout + stderr).includes(text));
    }
    if (exit === 2) {
      assert.equal(stdout, '');
      assert.match(stderr, /caller-redacted/);
      assert.throws(() => compareVerified(image, ...raw), { code: 'ERR_KNOLO_COMPARISON' });
      continue;
    }
    const comparison = compareVerified(image, ...raw);
    assert.equal(comparison.status, status);
    if (status === 'review-plan') assert.deepEqual(comparison.changes, ['plan']);
    if (status === 'different-context') assert.deepEqual(comparison.changes, ['pack']);
    const policy = checkBaseline(comparison);
    assert.equal(policy.warning, status === 'review-plan');
    assert.deepEqual(JSON.parse(stdout), command === 'compare' ? comparison : { ...policy, comparison });
  }
});

test('a host can repeat the stored text or add one explicit question mark locally', () => {
  const local = (name) => fileURLToPath(new URL(name, import.meta.url));
  function run(name, ...options) {
    const result = spawnSync(
      process.execPath,
      [local('replay-one.mjs'), local('../files.v5'), local(name), ...options],
      { encoding: 'utf8', windowsHide: true, timeout: 120000 }
    );
    assert.doesNotMatch(result.stdout + result.stderr, /box:reader|paired observation|[.]v5|qr_[a-f0-9]{24}/i);
    return result;
  }
  const saved = run('tools-0.2.2.json');
  assert.equal(saved.status, 0, saved.stderr);
  const full = JSON.parse(saved.stdout);
  assert.equal(full.originalTo022.status, 'same-read');
  assert.deepEqual(full.originalTo025, full.betweenVersions);
  assert.equal(full.betweenVersions.status, 'review-return');
  assert.equal(full.betweenVersions.firstObjectChanged, true);
  assert.ok(!Object.hasOwn(full, 'appendedQuestionMark'));
  const variant = run('../receipt-spots.json', '--question');
  assert.equal(variant.status, 0, variant.stderr);
  const { betweenVersions, appendedQuestionMark } = JSON.parse(variant.stdout);
  assert.equal(betweenVersions.status, 'same-read');
  assert.equal(appendedQuestionMark.betweenVersions.status, 'review-plan');
  assert.deepEqual(appendedQuestionMark.within025.changes, ['query']);
  assert.ok(appendedQuestionMark.within022.changes.includes('plan'));
  for (const cap of [1199, 1200]) {
    const boundary = run('../receipt-spots.json', '--cap', String(cap), '1', '1037', '1200');
    assert.equal(boundary.status, 0, boundary.stderr);
    const result = JSON.parse(boundary.stdout);
    assert.equal(result.betweenVersions.status, 'same-read');
    assert.ok(result.originalRanges.every((x) => !x.covered));
    assert.ok(result.requiredSpan.againstOriginal.every((x) => x.covered === (cap === 1200)));
  }
  for (const bad of [run('../pin.json'), run('../receipt-cross.json', '--unknown')]) {
    assert.equal(bad.status, 2);
    assert.equal(bad.stdout, '');
  }
});
