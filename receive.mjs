// SPDX-License-Identifier: Apache-2.0
// Check a complete, independently approved lab run at a receiving host.
// Nothing in the downloaded folder can choose code, paths, or a mount list.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  copyFileSync, constants, lstatSync, mkdirSync, mkdtempSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { pinPassages } from './pin-passages.mjs';
import { file, json, readWindow } from './read-window.mjs';

const MiB = 1024 * 1024;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const encoded = (value) => JSON.stringify(value, null, 2) + '\n';
const fresh = { flag: 'wx', mode: 0o600 };
const usage = 'node receive.mjs CHECK REPORT_SHA256 CORE HOST CONFIG NEW_DIR [--visible ID ... | --only ID ...]';

function input(args) {
  const [dir, digest, core, host, config, out, mode, ...ids] = args;
  assert.ok(out && !args.some(s => !s));
  assert.match(digest, /^[0-9a-fA-F]{64}$/);
  assert.ok(['mcp', 'ai-sdk', 'mastra', 'openai-agents'].includes(host));
  let scope;
  if (mode !== undefined) {
    assert.ok(mode === '--visible' || mode === '--only');
    assert.ok(ids.length && new Set(ids).size === ids.length && ids.every(id => !id.startsWith('--')));
    scope = mode === '--visible' ? { visible: ids } : { imageIds: ids };
  }
  return {
    dir: resolve(dir), digest: digest.toLowerCase(), core: resolve(core),
    host, config: resolve(config), out: resolve(out), scope,
  };
}

// Both source files belong to the local Knolo checkout, never to the ZIP.
// These checks identify the reviewed example. Use a trusted build for the
// rest of that checkout, its dependencies, and your own static host config.
async function adapter(root) {
  const folder = join(root, 'examples', 'search-preflight');
  const preflight = join(folder, 'preflight.mjs');
  assert.equal(sha(file(preflight, MiB)), 'eaec0f4ebd46ef0e80801fcb026042b43e9c8f233d4285773230fa3bf493e359');
  assert.equal(sha(file(join(folder, 'hosts.mjs'), MiB)), '89557cad97ad3949138a0360ffc014540430e82b418c13fbcd1f0a704582f9ee');
  return (await import(pathToFileURL(preflight).href)).preflight;
}

export async function approved({ dir, digest }, hint) {
  hint('Check the extracted folder and the approved run/report.json SHA-256. The scope digest is for verify-scope.mjs.');
  const saved = join(dir, 'run');
  assert.ok(lstatSync(dir).isDirectory() && lstatSync(saved).isDirectory());
  const bytes = file(join(saved, 'report.json'), 64 * MiB);
  assert.equal(sha(bytes), digest);
  const strict = json(bytes).strict;
  const paths = ['image.v5', 'policy.json', 'plan.json'].map(name => join(dir, name));
  hint('Check the original files, questions and references against the plan.');
  const expected = pinPassages(file(paths[0], 32 * MiB), file(paths[1], MiB), json(file(join(dir, 'questions.json'), MiB)));
  const planBytes = file(paths[2], MiB);
  assert.deepEqual(json(planBytes), expected);
  // Rerun both readers at every limit before the first adapter call.
  const result = await readWindow([...paths, '--recheck', saved, digest, ...(strict ? ['--require-all'] : [])], hint);
  assert.equal(result.report.planSha256, sha(planBytes));
  return result;
}

function checkMount(config, plan) {
  const targets = config.mounts.filter(m => m.id === plan.imageId);
  assert.equal(targets.length, 1);
  const [target] = targets;
  assert.equal(target.sha256, plan.sha256);
  assert.equal(target.stateRoot, plan.stateRoot);
  assert.equal(target.principal, plan.principal);
  assert.ok(isAbsolute(target.policyPath));
  assert.equal(sha(file(target.policyPath, MiB)), plan.policySha256);
}

async function measure(args, plan, report, hint, temp) {
  hint('Check the trusted receiver config, its target pin, policy, principal and static mounts.');
  const settings = file(args.config, MiB);
  const config = json(settings);
  checkMount(config, plan);
  hint('Use the matching search-preflight example in a trusted, built Knolo checkout.');
  const preflight = await adapter(args.core);
  const { host, scope, digest } = args;
  const { imageId: mount, after: limit } = plan;
  const selected = report.runs.find(r => r.side === 'after' && r.limit === limit);
  const before = report.runs.find(r => r.side === 'before' && r.limit === plan.before);
  const rows = [];
  for (const [i, task] of plan.cases.entries()) {
    const n = i + 1;
    const label = 'Case ' + n + '. ';
    hint(label + 'The approved result changed. Recheck the download and digest.');
    const row = selected.rows[i];
    const raw = file(join(args.dir, 'run', 'after-' + limit + '-' + n + '.json'), 16 * MiB);
    assert.ok(row.ok && row.bundleSha256 === 'sha256-' + sha(raw));
    // The new reader may pass a task the old one missed. Always use the
    // newly approved row. Include every no-hit control. No automatic probes.
    const review = { host, mount, limit, need: task.need, bundleSha256: row.bundleSha256, scope };
    hint(label + 'The host check did not finish. Check permissions, scope, limits and audit retention.');
    const { report: checked, evidence } = await preflight(config, raw, review);
    const { current } = checked;
    assert.equal(checked.bundleSha256, row.bundleSha256);
    assert.deepEqual(checked.need, task.need);
    const records = current.sources ?? [{ ...current, imageId: mount, evidence: 'current' }];
    assert.deepEqual(records.map(s => s.imageId), scope?.visible ?? scope?.imageIds ?? [mount]);
    assert.equal(Object.keys(evidence).length, records.length);
    const sources = records.map(({ imageId, hits, receiptId, bundleSha256, evidence: key }, j) => {
      const bytes = evidence[key];
      assert.equal('sha256-' + sha(bytes), bundleSha256);
      const bundle = json(bytes);
      assert.ok(bundle.redacted.caller && !Object.hasOwn(bundle.receipt, 'caller'));
      assert.equal(bundle.receipt.receiptId, receiptId);
      assert.equal(bundle.receipt.query, task.query);
      assert.equal(bundle.receipt.imageId, imageId);
      assert.equal(bundle.receipt.hitCount, hits);
      const name = 'receipt-' + n + '-' + (j + 1) + '.json';
      writeFileSync(join(temp, name), bytes, fresh);
      return { file: name, hits, receiptId, bundleSha256 };
    });
    const control = task.need === 'empty';
    if (control) assert.equal(current.covered, sources.every(s => s.hits === 0));
    rows.push({
      number: n, baseline: row.bundleSha256, gained: !before.rows[i].ok, control,
      passed: current.covered, appliedLimit: current.appliedLimit,
      hits: current.hits, excerptBytes: current.excerptBytes, ranges: current.ranges, sources,
    });
  }
  const passed = rows.filter(row => row.passed).length;
  return {
    version: 1, approvedSha256: digest, planSha256: report.planSha256, configSha256: sha(settings),
    host, mount, scope: scope ?? { imageIds: [mount] }, requestLimit: limit,
    passed, accepted: passed === rows.length, rows,
  };
}

function save(out, temp, report) {
  mkdirSync(out, { mode: 0o700 });
  for (const { sources } of report.rows) {
    for (const { file: name } of sources)
      copyFileSync(join(temp, name), join(out, name), constants.COPYFILE_EXCL);
  }
  // A partial copy has no completion record.
  const bytes = encoded(report);
  writeFileSync(join(out, 'report.json'), bytes, fresh);
  return sha(bytes);
}

export async function receive(args, hint) {
  const options = input(args);
  hint('Choose an unused output directory. Keep the saved queries, policy and receipts private.');
  assert.equal(lstatSync(options.out, { throwIfNoEntry: false }), undefined);
  const { report, plan } = await approved(options, hint);
  if (!report.accepted || report.selected.newPass !== plan.cases.length) {
    console.error('Held. The approved plan is incomplete. No host calls were made.');
    return 1;
  }
  hint('A writable private temporary directory is required.');
  const temp = mkdtempSync(join(tmpdir(), 'sheet-receive-'));
  try {
    const result = await measure(options, plan, report, hint, temp);
    hint('Could not save all evidence. Discard any partial copy and choose a new directory.');
    const hash = save(options.out, temp, result);
    console.error('Host report SHA-256 ' + hash);
    for (const row of result.rows) {
      const reason = row.control ? 'no-hit control' : row.gained ? 'newly passing text' : 'text';
      const outcome = row.passed ? 'pass' : row.control ? 'unexpected hit' :
        row.ranges.filter(r => r.status !== 'covered').map(r => {
          const at = r.rank ? ' at #' + r.rank + (r.mountRank ? ' (#' + r.mountRank + ' in source)' : '') : '';
          return r.status + at + ' (' + r.missingBytes + ' B missing)';
        }).join(', ');
      console.log('Case ' + row.number + ' · ' + reason + ' · ' + outcome +
        ' · hits by source [' + row.sources.map(s => s.hits).join(', ') + ']');
    }
    console.log((result.accepted ? 'PASS' : 'HOLD') + ' ' + result.passed + '/' + result.rows.length);
    return result.accepted ? 0 : 1;
  } finally {
    rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  let message = usage;
  try {
    process.exitCode = await receive(process.argv.slice(2), text => { message = text; });
  } catch {
    console.error('Stopped. ' + message);
    process.exitCode = 2;
  }
}
