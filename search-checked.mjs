// SPDX-License-Identifier: Apache-2.0
// Both environments exercise the published services and receipt CLI. In a
// browser build only, the Node filesystem, digest and path imports use memory.
import { readFile, unlink } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { KnoloOpenClawService as Before } from '@knolo/tools';
import { KnoloOpenClawService as After } from './study/node_modules/@knolo/tools/dist/index.js';
import { runReceiptCli } from './node_modules/@knolo/cli/bin/receipt.mjs';
import * as core from '@knolo/core';

const utf8 = new TextEncoder();
const same = (left, right) => left.length === right.length && left.every((v, i) => right[i] === v);
function check(ok) {
  if (!ok) throw new Error('Receipt or excerpt mismatch.');
}
async function cli(dir, ...args) {
  let output;
  await runReceiptCli(args, {
    cwd: dir, homeDir: dir, core,
    print: (s) => { check(!output); output = JSON.parse(s); },
  });
  check(output);
  return output;
}

async function exportOne({ dir, query, limit, source, result }) {
  const { path: imagePath, plan: { principal, stateRoot, imageId }, policy, plan, objects } = source;
  const bundlePath = join(dir, 'redacted.json'), auditDir = join(dir, 'audit'), policyPath = join(dir, 'policy.json');
  const id = result.receipts[0].receiptId;
  await cli(dir, 'export', id, '--audit-dir', auditDir, '--policy', policyPath, '--redact', '--out', bundlePath);
  const proof = await cli(dir, 'verify', bundlePath, '--pack', imagePath);
  const cite = await cli(dir, 'cite', bundlePath, '--pack', imagePath);
  const current = new Uint8Array(await readFile(bundlePath));
  const file = JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(current));
  const now = file.receipt;
  check(file.type === 'openclaw-knolo-query-v1' && file.principal === principal &&
    file.pack.stateRoot === stateRoot && file.pack.byteSha256 === plan.sha256 &&
    Object.keys(file.pack).length === 2 && Object.keys(file.redacted).length === 1);
  check(JSON.stringify(file.policy) === JSON.stringify(JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(policy))));
  check(proof.ok && proof.decision === 'allow' && proof.redactedCaller &&
    proof.integrity === 'record-and-replay' && proof.receiptId === id &&
    proof.principal === principal && proof.stateRoot === stateRoot && proof.byteSha256 === plan.sha256);
  check(cite.bundleSha256 === 'sha256-' + createHash('sha256').update(current).digest('hex') && cite.pack.byteSha256 === plan.sha256 &&
    cite.pack.stateRoot === stateRoot && file.redacted.caller === true &&
    !('caller' in now) && !('recordDigest' in now));
  check(now.receiptId === id && now.imageId === imageId && now.query === query &&
    now.queryResult.plan.limit === limit && now.returned.length === result.hits.length);
  for (const [i, hit] of result.hits.entries()) {
    const { objectId, start, end } = now.returned[i];
    check(start === 0 && hit.start === start && hit.end === end && hit.objectId === objectId);
    const source = objects.get(objectId);
    check(source && end > 0 && end <= source.length);
    const raw = source.subarray(0, end);
    const delivered = utf8.encode(hit.excerpt);
    if (same(raw.subarray(0, 3), [239, 187, 191]) && same(raw.subarray(3), delivered)) {
      throw Object.assign(new Error('Excerpt mismatch.'), { code: 'EXCERPT_BOM' });
    }
    check(same(raw, delivered));
  }
  await unlink(bundlePath);
  return { current, now, result };
}

// Source order is part of the request. Keep the combined hit order for
// the application, then verify each source against its own receipt.
export async function searchChecked(dir, sources, version, limit, query, imageIds) {
  const Service = version === '0.2.2' ? Before : After;
  check(['0.2.2', '0.2.5'].includes(version));
  const service = await Service.create({
    auditDir: join(dir, 'audit'), grokHome: dir,
    maxHits: Math.max(8, limit), maxExcerptBytes: sources[0].plan.maxExcerptBytes,
    mounts: sources.map(({ path, plan }) => ({
      id: plan.imageId, principal: plan.principal, agents: ['reader'], path,
      policyPath: join(dir, 'policy.json'), sha256: plan.sha256, stateRoot: plan.stateRoot,
    })),
  });
  const request = { query, limit, ...(imageIds ? { imageIds } : {}) };
  const result = await service.search(request, { agentId: 'reader' });
  for (const { receiptId } of result.receipts) await service.verifyReceipt(receiptId);
  return checkResponse(dir, sources, request, result);
}

// Both the embedded service and a separately launched MCP server write an
// audit log. Export the exact returned IDs and verify each file with the CLI.
export async function checkResponse(dir, sources, { query, limit, imageIds }, result) {
  const expected = imageIds ?? sources.map(s => s.plan.imageId);
  check(result.version === 1 && result.receipts.length === expected.length);
  check(result.hits.every(h => expected.includes(h.imageId)));
  const verified = [];
  for (const [i, imageId] of expected.entries()) {
    const receipt = result.receipts[i];
    const source = sources.find(s => s.plan.imageId === imageId);
    check(source && receipt.imageId === imageId);
    const hits = result.hits.filter(h => h.imageId === imageId);
    verified.push(await exportOne({
      dir, query, limit, source, result: { version: result.version, hits, receipts: [receipt] },
    }));
  }
  return { verified, hits: result.hits };
}
