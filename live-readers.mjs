// SPDX-License-Identifier: Apache-2.0
// Shared, local reader comparison. Only the installed, locked services run code.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as core from '@knolo/core';
import { runReceiptCli } from './node_modules/@knolo/cli/bin/receipt.mjs';
import { KnoloOpenClawService as Before } from '@knolo/tools';
import { KnoloOpenClawService as After } from './study/node_modules/@knolo/tools/dist/index.js';

const sha = (b) => createHash('sha256').update(b).digest('hex');
export { Before, After };
export const caller = Object.freeze({ agentId: 'reader' });
for (const [prefix, version] of [['./', '0.2.2'], ['./study/', '0.2.5']]) {
  for (const [pkg, expected] of [['tools', version], ['core', '6.2.4']]) {
    const location = new URL(prefix + 'node_modules/@knolo/' + pkg + '/package.json', import.meta.url);
    assert.equal(JSON.parse(readFileSync(location)).version, expected);
  }
}

async function cli(dir, ...args) {
  let output;
  await runReceiptCli(args, { cwd: dir, homeDir: dir, core, print: (s) => { output = JSON.parse(s); } });
  assert.ok(output);
  return output;
}

async function check(dir, file, imagePath) {
  const bytes = readFileSync(file);
  const proof = await cli(dir, 'verify', file, '--pack', imagePath);
  assert.ok(proof.ok && proof.decision === 'allow' && proof.redactedCaller && proof.integrity === 'record-and-replay');
  const citation = await cli(dir, 'cite', file, '--pack', imagePath);
  assert.equal(citation.bundleSha256, 'sha256-' + sha(bytes));
  return bytes;
}

export async function search(dir, { path, policyPath, note, original }, Service, cap, limit, query = note.receipt.query) {
  const { pack, principal, receipt: old } = note;
  const id = old.imageId;
  const service = await Service.create({
    auditDir: dir, grokHome: dir, maxHits: Math.max(8, limit), maxExcerptBytes: cap,
    mounts: [{ id, path, policyPath, principal, agents: ['reader'], sha256: pack.byteSha256, stateRoot: pack.stateRoot }],
  });
  const result = await service.search({ query, limit, imageIds: [id] }, caller);
  const out = join(dir, 'current.json');
  assert.equal(result.receipts.length, 1);
  const ref = pack.reference === undefined ? [] : ['--pack-ref', pack.reference];
  await cli(dir, 'export', result.receipts[0].receiptId, '--audit-dir', dir, '--policy', policyPath, '--redact', '--out', out, ...ref);
  const current = await check(dir, out, path);
  const live = JSON.parse(current);
  for (const key of ['pack', 'policy', 'principal']) assert.deepEqual(live[key], note[key]);
  const now = live.receipt;
  assert.equal(now.imageId, id);
  assert.equal(now.receiptId, result.receipts[0].receiptId);
  assert.equal(now.query, query);
  assert.equal(now.queryResult.plan.limit, limit);
  assert.deepEqual(now.returned, result.hits.map(({ objectId, start, end }) => ({ objectId, start, end })));
  for (const hit of result.hits) {
    assert.equal(hit.start, 0);
    const expected = original(hit), delivered = Buffer.from(hit.excerpt);
    if (expected.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])) &&
        delivered.equals(expected.subarray(3))) {
      const error = new Error('The excerpt omitted the leading UTF-8 BOM.');
      error.code = 'EXCERPT_BOM';
      throw error;
    }
    assert.deepEqual(delivered, expected);
  }
  return { current, now, result, service };
}

export async function withReviewed(image, input, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-reader-'));
  try {
    const path = join(dir, 'image.v5'), policyPath = join(dir, 'policy.json'), file = join(dir, 'ref.json');
    writeFileSync(path, image, { mode: 0o600, flag: 'wx' });
    writeFileSync(file, input, { mode: 0o600, flag: 'wx' });
    const reviewed = await check(dir, file, path);
    const note = JSON.parse(reviewed);
    assert.equal(note.type, 'openclaw-knolo-query-v1');
    const { textQuery, limit } = note.receipt.queryResult.plan;
    assert.ok(textQuery && Number.isSafeInteger(limit) && limit > 0 && limit <= 1000);
    writeFileSync(policyPath, JSON.stringify(note.policy), { mode: 0o600, flag: 'wx' });
    const objects = new Map(core.openKnowledgeImageV5(image).materialize().objects.map((o) => [o.id, Buffer.from(o.bytes)]));
    function original({ objectId, start, end }) {
      const bytes = objects.get(objectId);
      assert.ok(start >= 0 && start < end && end <= bytes.length);
      return bytes.subarray(start, end);
    }
    const { returned } = note.receipt;
    assert.equal(new Set(returned.map((e) => e.objectId)).size, returned.length);
    const segments = returned.map(original);
    return await fn(dir, { image, path, policyPath, reviewed, note, segments, original });
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
