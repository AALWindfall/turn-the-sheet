// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { KnoloOpenClawService } from '@knolo/tools';
import { compareVerified, checkBaseline, coverageVerified } from './host.mjs';

const path = (name) => fileURLToPath(new URL(name, import.meta.url));
const read = (name) => readFileSync(path(name));
const pack = path('../files.v5');
const image = readFileSync(pack);
const receipt = read('../receipt-spots.json');
const pair = (name) => ['0.2.2', '0.2.5'].map((v) => read(name + '-' + v + '.json'));
const code = 'ERR_KNOLO_COMPARISON';

test('the in-memory path reproduces all three reader outcomes and exact bundle citations', () => {
  const manifest = JSON.parse(read('reads.json'));
  for (const [name, reason, pass, warning] of [
    ['tools', 'review-return', false, false],
    ['short', 'same-read', true, false],
    ['control', 'review-plan', true, true],
  ]) {
    const captured = pair(name);
    const report = compareVerified(image, ...captured);
    assert.deepEqual(checkBaseline(report), { pass, warning, reason });
    assert.equal(report.firstDifference, name === 'tools' ? 1 : null);
    assert.deepEqual(
      report.citations.map((c) => c.bundleSha256),
      manifest[name].map((v) => 'sha256-' + v.sha256)
    );
    for (const raw of captured) {
      const { principal, receipt: r } = JSON.parse(raw);
      for (const text of [principal, r.query, r.receiptId, r.imageId, r.returned[0].objectId])
        assert.ok(!JSON.stringify(report).includes(text));
    }
  }
});

test('all three guide queries match their CLI citations, two different questions are held', () => {
  const evidence = JSON.parse(read('../evidence.json'));
  for (const key of ['spots', 'cross', 'drift']) {
    const raw = read('../' + evidence[key].filename);
    const same = compareVerified(image, raw, new Uint8Array(raw));
    assert.deepEqual(same.citations, [evidence[key].cite, evidence[key].cite]);
    assert.equal(checkBaseline(same).pass, true);
  }
  const context = compareVerified(image, receipt, read('../receipt-drift.json'));
  assert.equal(context.status, 'different-context');
  assert.equal(checkBaseline(context).pass, false);
});

test('bounded byte views use the exact export, including insignificant JSON whitespace', () => {
  const padding = Buffer.alloc(1024 * 1024 - receipt.length, 32);
  const padded = Buffer.concat([receipt, padding]);
  const envelope = Buffer.concat([Buffer.from('abc'), receipt, Buffer.from('xyz')]);
  const slice = envelope.subarray(3, 3 + receipt.length);
  const report = compareVerified(image, slice, padded);
  assert.equal(report.status, 'same-read');
  assert.notEqual(report.citations[0].bundleSha256, report.citations[1].bundleSha256);
  assert.equal(report.citations[0].bundleSha256, JSON.parse(read('../evidence.json')).spots.cite.bundleSha256);
});

test('invalid input, image mismatch and invalid UTF-8 fail without disclosing the input', () => {
  const secret = Buffer.from('private-marker');
  for (const args of [
    [image, receipt, secret],
    [image, receipt, JSON.parse(receipt)],
    [image, receipt, Buffer.from([0xff, 0xfe])],
    [image, receipt, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), receipt])],
    [image, Buffer.alloc(0), receipt],
    [image, new Uint8Array(1024 * 1024 + 1), receipt],
    [new Uint8Array(32 * 1024 * 1024 + 1), receipt, receipt],
    [image.subarray(1), receipt, receipt],
  ]) {
    assert.throws(
      () => compareVerified(...args),
      (e) => {
        assert.equal(e.code, code);
        assert.equal(e.cause, undefined);
        assert.doesNotMatch(e.message, /private-marker|paired observation|box:reader|\.json/);
        return true;
      }
    );
  }
});

test('same wrong searches pass a stability check, only approved passages meet the host requirement', () => {
  const wrong = read('tools-0.2.5.json');
  assert.equal(checkBaseline(compareVerified(image, wrong, wrong)).pass, true);
  const miss = coverageVerified(image, receipt, wrong);
  assert.equal(miss.covered, false);
  assert.deepEqual(miss.firstGap, { entry: 1, reason: 'missing-object' });
  assert.doesNotMatch(JSON.stringify(miss), /paired|reader|ends|qr_|\.json/);
  const another = coverageVerified(image, receipt, read('tools-0.2.2.json'));
  assert.equal(another.queryChanged, true);
  assert.deepEqual(another.at, [1]);
  assert.equal(another.covered, true);
  assert.equal(coverageVerified(image, receipt, read('short-0.2.5.json')).covered, true);
  assert.throws(() => coverageVerified(image, receipt, receipt, { entry: 1, start: 0, end: 1347 }), { code });
  assert.throws(() => coverageVerified(image, receipt, Buffer.from('ignored private text')), { code });
});

test('fresh exports cover no hits, later hits, publisher references, redaction and shorter excerpts', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-host-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const cli = fileURLToPath(new URL('bin/knolo.mjs', import.meta.resolve('@knolo/cli/package.json')));
  const policyPath = path('../policy.json');
  const { sha256, stateRoot } = JSON.parse(read('../pin.json'));
  const config = {
    mounts: [
      { id: 'slate', path: pack, sha256, stateRoot, policyPath, principal: 'box:reader', agents: ['reader'] },
    ],
    auditDir: dir,
  };
  const service = await KnoloOpenClawService.create(config);
  const env = { HOME: dir, USERPROFILE: dir, TEMP: dir, TMP: dir, TMPDIR: dir };
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  function run(...args) {
    const r = spawnSync(process.execPath, [cli, 'receipt', ...args], {
      cwd: dir,
      env,
      encoding: 'utf8',
      timeout: 45000,
      windowsHide: true,
    });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  }
  let number = 0;
  async function capture(query, limit, ...options) {
    const { receipts } = await service.search({ query, limit, imageIds: ['slate'] }, { agentId: 'reader' });
    const file = join(dir, 'test-' + ++number + '.json');
    run('export', receipts[0].receiptId, '--audit-dir', dir, '--policy', policyPath, '--out', file, ...options);
    return { raw: readFileSync(file), file };
  }
  const empty = await capture('weather forecast', 1, '--redact');
  const none = compareVerified(image, empty.raw, empty.raw);
  assert.equal(coverageVerified(image, empty.raw, empty.raw).status, 'empty-reference');
  assert.deepEqual(checkBaseline(none), { pass: false, warning: false, reason: 'empty' });
  const query = 'paired OR blank OR drift';
  const short = await capture(query, 2, '--redact');
  const full = await capture(query, 5, '--redact');
  const more = compareVerified(image, short.raw, full.raw);
  assert.equal(coverageVerified(image, short.raw, full.raw).covered, true);
  assert.equal(coverageVerified(image, full.raw, short.raw).firstGap.entry, 3);
  assert.equal(more.status, 'review-return');
  assert.equal(more.firstDifference, 3);
  assert.equal(more.details.returnChange, 'added');
  assert.deepEqual(more.details.returned, [2, 5]);
  const less = compareVerified(image, full.raw, short.raw);
  assert.equal(less.firstDifference, 3);
  assert.equal(less.details.returnChange, 'removed');
  for (const [i, x] of [short, full].entries()) {
    const report = run('verify', x.file, '--pack', pack);
    assert.equal(report.integrity, 'record-and-replay');
    assert.equal(report.decision, 'allow');
    assert.deepEqual(more.citations[i], run('cite', x.file, '--pack', pack));
  }
  const labelled = await capture(query, 2, '--redact', '--pack-ref', 'example/guide@1.2.0');
  assert.equal(run('cite', labelled.file, '--pack', pack).pack.reference, 'example/guide@1.2.0');
  const same = compareVerified(image, labelled.raw, labelled.raw);
  assert.equal(checkBaseline(same).pass, true);
  assert.doesNotMatch(JSON.stringify(same), /example\/guide/);
  const changed = compareVerified(image, labelled.raw, short.raw);
  assert.equal(coverageVerified(image, labelled.raw, short.raw).status, 'different-scope');
  assert.equal(changed.status, 'different-context');
  assert.deepEqual(changed.changes, ['pack']);
  const unredacted = await capture(query, 2);
  assert.throws(() => compareVerified(image, short.raw, unredacted.raw), { code });
  await service.reload({ ...config, maxExcerptBytes: 128 });
  const excerpt = await capture(query, 2, '--redact');
  const clipped = compareVerified(image, short.raw, excerpt.raw);
  assert.deepEqual(clipped.changes, ['returned']);
  assert.equal(clipped.firstDifference, 1);
  assert.equal(clipped.details.firstHitDifference, null);
  assert.equal(clipped.details.returnChange, 'range');
  assert.equal(checkBaseline(clipped).pass, false);
  assert.deepEqual(clipped.citations[1], run('cite', excerpt.file, '--pack', pack));
  const rule = { entry: 1, start: 1037, end: 1200 };
  for (const maxExcerptBytes of [1199, 1200]) {
    await service.reload({ ...config, maxExcerptBytes });
    const candidate = await capture('paired observation', 1, '--redact');
    const result = coverageVerified(image, receipt, candidate.raw, rule);
    assert.equal(result.covered, maxExcerptBytes === 1200);
    assert.equal(coverageVerified(image, receipt, candidate.raw).covered, false);
    assert.deepEqual(result.citations[1], run('cite', candidate.file, '--pack', pack));
  }
});
