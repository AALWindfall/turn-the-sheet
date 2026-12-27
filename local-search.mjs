// SPDX-License-Identifier: Apache-2.0
// Run the two npm services and the CLI receipt commands in a single worker.
// Only the storage adapter is specific to this page.
import { KnoloOpenClawService as Before } from '@knolo/tools';
import { KnoloOpenClawService as After } from './study/node_modules/@knolo/tools/dist/index.js';
import { runReceiptCli } from './node_modules/@knolo/cli/bin/receipt.mjs';
import * as core from '@knolo/core';
import {
  auditDir, bundlePath, imagePath, policyPath, mount, readFile, clear, hash,
} from './memory-io.mjs';

const utf8 = new TextEncoder();
const same = (left, right) => left.length === right.length && left.every((v, i) => right[i] === v);
function check(ok) {
  if (!ok) throw new Error('Receipt or excerpt mismatch.');
}
async function cli(...args) {
  let output;
  await runReceiptCli(args, {
    cwd: '/test', homeDir: '/test', core,
    print: (s) => { check(!output); output = JSON.parse(s); },
  });
  check(output);
  return output;
}

export async function searchOnce(context, version, limit, query) {
  const { image, policy, plan, objects } = context;
  const { imageId, principal, stateRoot, maxExcerptBytes } = plan;
  const Service = version === '0.2.2' ? Before : After;
  check(['0.2.2', '0.2.5'].includes(version));
  mount(image, policy);
  try {
    const service = await Service.create({
      auditDir, grokHome: '/test', maxHits: Math.max(8, limit), maxExcerptBytes,
      mounts: [{
        id: imageId, principal, agents: ['reader'], path: imagePath,
        policyPath, sha256: plan.sha256, stateRoot,
      }],
    });
    const result = await service.search({ query, limit, imageIds: [imageId] }, { agentId: 'reader' });
    check(result.receipts.length === 1);
    const id = result.receipts[0].receiptId;
    await service.verifyReceipt(id);
    await cli('export', id, '--audit-dir', auditDir, '--policy', policyPath, '--redact', '--out', bundlePath);
    const proof = await cli('verify', bundlePath, '--pack', imagePath);
    const cite = await cli('cite', bundlePath, '--pack', imagePath);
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
    check(cite.bundleSha256 === 'sha256-' + hash(current) && cite.pack.byteSha256 === plan.sha256 &&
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
    return { current, now, result };
  } finally {
    clear();
  }
}
