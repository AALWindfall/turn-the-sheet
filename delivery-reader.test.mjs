// SPDX-License-Identifier: Apache-2.0
// node --test delivery-reader.test.mjs
// With the study lockfile installed, run both: node delivery-reader.test.mjs --study
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import { deliverReviewed } from './delivery.mjs';

const cli = fileURLToPath(new URL('bin/knolo.mjs', import.meta.resolve('@knolo/cli/package.json')));
const denied = { code: 'ERR_KNOLO_DELIVERY' };
const caller = { agentId: 'reader' };

// Make one chunk in memory. Only the mount, policy and audit log need temporary files.
async function capture(t, Service, text, readable = true) {
  const dir = mkdtempSync(join(tmpdir(), 'sheet-reader-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const principal = 'box:reader';
  const policy = {
    version: 1,
    default: 'deny',
    rules: (readable ? ['query', 'read'] : ['query']).map((action) => ({
      action, principal, effect: 'allow', kind: 'chunk',
    })),
  };
  const { bytes: image, stateRoot } = createKnowledgeImageV5({
    objects: [{ kind: 'chunk', bytes: Buffer.from(text), meta: {} }],
    policy,
  });
  const path = join(dir, 'notes.v5'), policyPath = join(dir, 'policy.json');
  writeFileSync(path, image);
  writeFileSync(policyPath, JSON.stringify(policy));
  const sha256 = createHash('sha256').update(image).digest('hex');
  const config = {
    mounts: [{ id: 'notes', path, policyPath, principal, sha256, stateRoot, agents: ['reader'] }],
    auditDir: dir,
  };
  const service = await Service.create(config);
  async function search() {
    const result = await service.search({ query: 'marker', limit: 1 }, caller);
    const raw = execFileSync(process.execPath, [
      cli, 'receipt', 'export', result.receipts[0].receiptId, '--audit-dir', dir,
      '--policy', policyPath, '--redact',
    ], { cwd: dir, windowsHide: true, timeout: 30000 });
    return { raw, result };
  }
  const approved = await search();
  assert.equal(approved.result.hits[0].excerpt, text);
  await service.reload({ ...config, maxExcerptBytes: 8 });
  const { raw: current, result } = await search();
  // Byte 8 is inside a three-byte character. The next read starts at byte 7.
  assert.equal(result.hits[0].excerpt, 'marker ');
  assert.equal(result.hits[0].end, 7);
  return { image, reviewed: approved.raw, current, result, get: (args) => service.get(args, caller) };
}

const readers = [['0.2.2', './']];
if (process.argv.includes('--study')) readers.push(['0.2.5', './study/']);
for (const [version, prefix] of readers) {
  const base = new URL(prefix + 'node_modules/@knolo/tools/', import.meta.url);
  const pkg = JSON.parse(readFileSync(new URL('package.json', base)));
  assert.equal(pkg.version, version);
  const { KnoloOpenClawService } = await import(new URL(pkg.exports['.'].import, base));

  test(version + ' resumes at each actual UTF-8 boundary', async (t) => {
    const text = 'marker 甲乙🙂丙丁戊';
    const input = await capture(t, KnoloOpenClawService, text);
    const { report, passages } = await deliverReviewed({ ...input, maxGets: 3, maxBytes: 26 });
    assert.deepEqual(passages, [text]);
    assert.deepEqual(report.ranges, [
      { entry: 1, start: 7, end: 13 },
      { entry: 1, start: 13, end: 20 },
      { entry: 1, start: 20, end: 26 },
    ]);
    assert.equal(report.reusedBytes, 7);
    assert.equal(report.fetchedBytes, 19);
    await assert.rejects(deliverReviewed({ ...input, maxGets: 2 }), denied);
  });

  test(version + ' requires the original U+FEFF at the start of a continuation', async (t) => {
    const text = 'marker \uFEFF蓝🙂';
    const input = await capture(t, KnoloOpenClawService, text);
    const replies = [];
    const get = async (args) => {
      const reply = await input.get(args);
      replies.push([reply.start, reply.end, reply.content]);
      return reply;
    };
    const delivery = deliverReviewed({ ...input, get });
    if (version === '0.2.2') {
      await assert.rejects(delivery, denied);
      assert.deepEqual(replies, [[7, 13, '蓝']]);
    } else {
      assert.deepEqual((await delivery).passages, [text]);
      assert.deepEqual(replies, [[7, 13, '\uFEFF蓝'], [13, 17, '🙂']]);
    }
  });

  test(version + ' holds the passage when the service permits search and denies read', async (t) => {
    const input = await capture(t, KnoloOpenClawService, 'marker 甲乙', false);
    const errors = [];
    const get = (args) => input.get(args).catch((error) => {
      errors.push(error.code);
      throw error;
    });
    await assert.rejects(deliverReviewed({ ...input, get }), denied);
    assert.deepEqual(errors, ['ACCESS_DENIED']);
  });
}

test('the short-excerpt CLI can restore eight default-size results across more than 32 calls', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sheet-wide-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const local = (file) => fileURLToPath(new URL(file, import.meta.url));
  const { sha256, stateRoot } = JSON.parse(readFileSync(local('pin.json')));
  const path = local('files.v5'), policyPath = local('policy.json');
  const { KnoloOpenClawService } = await import('@knolo/tools');
  const service = await KnoloOpenClawService.create({
    auditDir: dir, grokHome: dir,
    mounts: [{ id: 'slate', path, policyPath, principal: 'box:reader', sha256, stateRoot, agents: ['reader'] }],
  });
  const result = await service.search({ query: 'source' }, caller);
  assert.equal(result.hits.length, 8);
  const source = join(dir, 'reviewed.json');
  const options = { cwd: dir, windowsHide: true, timeout: 60000 };
  execFileSync(process.execPath, [
    cli, 'receipt', 'export', result.receipts[0].receiptId, '--audit-dir', dir,
    '--policy', policyPath, '--redact', '--out', source,
  ], options);
  const output = execFileSync(process.execPath, [local('proof.mjs'), 'deliver', path, source], options);
  const [{ report, searchExportUnchanged }] = JSON.parse(output).runs;
  assert.equal(report.deliveredBytes, result.hits.reduce((n, hit) => n + Buffer.byteLength(hit.excerpt), 0));
  assert.equal(report.deliveredBytes, 10568);
  assert.equal(report.gets, 45);
  assert.equal(report.status, 'recovered');
  assert.ok(searchExportUnchanged);
});
