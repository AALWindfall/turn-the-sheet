// SPDX-License-Identifier: Apache-2.0
// CLI only. Use a trusted local MCP configuration and audit directory.
// Never start a server, run a rebuild, search again or write an export.
import { deepStrictEqual, ok } from 'node:assert/strict';
import { join } from 'node:path';
import * as core from '@knolo/core';
import { parseKnoloMcpConfig } from '@knolo/mcp';
import { runReceiptCli } from '../node_modules/@knolo/cli/bin/receipt.mjs';
import { file } from '../read-window.mjs';
import { encode, parse } from '../receipt-map/files.mjs';
import { readQuote, withoutSignature } from './inspect.mjs';

const MiB = 1024 * 1024;
const json = path => parse(file(path, 4 * MiB));

export async function fromConfig(stdout, path, hint) {
  const { receiptId } = readQuote(stdout, hint);
  hint('Use your own local MCP config with absolute paths and unique mount IDs.');
  const config = parse(withoutSignature(file(path, MiB)));
  // MCP 0.2.7 accepts a bounded timeout unknown to 0.2.4. Validate it
  // before passing the rest to the pinned parser. No hook is run here.
  const hook = config.autoRebuild;
  if (hook && Object.hasOwn(hook, 'timeoutMs')) {
    ok(Number.isSafeInteger(hook.timeoutMs) && hook.timeoutMs >= 1 && hook.timeoutMs <= 600_000);
    delete hook.timeoutMs;
  }
  const { agentId, auditDir, mounts } = parseKnoloMcpConfig(config);
  const identifier = value => value !== '.' && value !== '..';
  ok(identifier(agentId) && mounts.every(m => identifier(m.id) && m.agents.every(identifier)));
  ok(new Set(mounts.map(m => m.id)).size === mounts.length);
  hint('The printed receipt must still be in the configured audit directory.');
  const record = json(join(auditDir, receiptId + '.json'));
  ok(record.receiptId === receiptId && record.version === 'openclaw-knolo-query-v1');
  hint('Check the original mount, its pins, agent and principal. A different mount of the same image cannot replace it.');
  const mount = mounts.find(m => m.id === record.imageId);
  ok(mount && mount.sha256 === record.byteSha256 && mount.stateRoot === record.stateRoot);
  ok(record.caller.agentId === agentId && mount.agents.includes(agentId) &&
    mount.principal === record.authorization.principal);
  const image = file(mount.path, 16 * MiB);
  hint('Check the original record, its policy and its image. Keep the audit unchanged during verification.');
  const policy = json(mount.policyPath);
  const note = await runReceiptCli([
    'export', receiptId, '--audit-dir', auditDir, '--policy', mount.policyPath, '--redact',
  ], { core, print() {} });
  const { caller, recordDigest, ...redacted } = record;
  deepStrictEqual(note.receipt, redacted);
  deepStrictEqual(note.policy, policy);
  // A redacted export drops the record digest. Check the unredacted original
  // here, then send only the normal CLI export through the portable checker.
  const original = core.verifyKnoloReceiptBundleV1({ ...note, receipt: record, redacted: null }, image);
  ok(original.ok && !original.redactedCaller && original.receiptId === receiptId);
  return { image, bundle: encode(note) };
}
