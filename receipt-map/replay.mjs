// SPDX-License-Identifier: Apache-2.0
// Run "node receipt-map/replay.mjs" after npm ci at the project root.
// This verifies saved bundles and compares parsed stdout. The recording supplies
// the link between each run and its exports. A receipt cannot authenticate stdout.
// No MCP process, live search, model or network is used here.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '@knolo/core';
import { runReceiptCli } from '../node_modules/@knolo/cli/bin/receipt.mjs';

const local = name => fileURLToPath(new URL(name, import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function pinned(name, digest) {
  const bytes = await readFile(local(name));
  assert.equal(sha(bytes), digest, 'Unexpected file digest for ' + name);
  return bytes;
}

const recording = await pinned('recording.json',
  '7827708a65a146a57f80b60057284ff8b6c4858c13f2e25030cb0a0c3a74781a');
const { packs, cases, policySha256 } = JSON.parse(recording);
const policy = JSON.parse(await pinned('../policy.json', policySha256));
const images = { skills: '../windows.v5', trialatlas: '../trialatlas.v5' };
for (const [id, file] of Object.entries(images)) {
  const bytes = await pinned(file, packs[id].sha256);
  assert.equal(core.mountKnowledgeImageV5(bytes).stateRoot, packs[id].stateRoot);
}

const seen = new Set();
async function replay({ raw, verify, cite }, query, id, file) {
  const { receipt: r, policy: rules, redacted } = JSON.parse(raw);
  assert(!seen.has(r.receiptId), 'Repeated receipt');
  assert.equal(r.query, query);
  assert.equal(r.imageId, id);
  assert.equal(r.hitCount, r.returned.length);
  assert.equal(r.queryResult.plan.limit, 3);
  assert.deepEqual(rules, policy);
  assert.deepEqual(redacted, { caller: true });
  assert(!('caller' in r || 'recordDigest' in r));
  assert.deepEqual(cite.pack, { byteSha256: packs[id].sha256, stateRoot: packs[id].stateRoot });
  assert.equal(cite.bundleSha256, 'sha256-' + sha(raw));

  // Preserve every byte including the final LF. The citation binds the file.
  await writeFile(file, raw, { flag: 'wx', mode: 0o600 });
  try {
    const cli = verb => runReceiptCli([verb, file, '--pack', local(images[id])], { core, print() {} });
    assert.deepEqual(await cli('verify'), verify);
    assert.deepEqual(await cli('cite'), cite);
    assert(verify.ok && verify.redactedCaller && verify.decision === 'allow');
    assert.equal(verify.integrity, 'record-and-replay');
    assert.equal(verify.receiptId, r.receiptId);
  } finally {
    await unlink(file);
  }
  seen.add(r.receiptId);
  return r;
}

const paths = r => r.returned.map(hit => hit.objectId);
async function compare({ query, mounts, before, after }, file) {
  assert.deepEqual([...mounts].sort(), ['skills', 'trialatlas']);
  assert.equal(before.receipts.length, 2);
  assert.equal(after.receipts.length, 1);
  const both = [];
  for (const [i, id] of mounts.entries()) {
    both.push(await replay(before.receipts[i], query, id, file));
  }
  const scoped = await replay(after.receipts[0], query, 'skills', file);
  const windows = both.find(r => r.imageId === 'skills');
  const other = both.find(r => r.imageId === 'trialatlas');
  const printed = both[0];
  const ids = both.flatMap(paths);
  // Paths are unambiguous object IDs in these fixtures. Fail on a collision.
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(before.stdout, { query, paths: ids, receiptId: printed.receiptId });
  const { imageId, stateRoot, hitCount, returned, receiptId } = scoped;
  assert.deepEqual(after.stdout, { query, imageId, stateRoot, hitCount, returned, receiptId, paths: paths(scoped) });
  assert.deepEqual(returned, windows.returned, 'Windows objects, ranges or relative order changed');

  // Reconstruct a second option from the original pair, keeping both sources.
  // Even when neither has hits, each searched pack needs its own receipt.
  const covered = new Set(paths(printed));
  const perSource = new Map(both.map(r => [r.imageId, r]));
  const mapped = mounts.flatMap(id => paths(perSource.get(id)));
  assert.deepEqual(mapped, before.stdout.paths);
  return {
    originalOK: printed.imageId === 'skills' && ids.every(id => covered.has(id)),
    originalHits: ids.length, covered: ids.filter(id => covered.has(id)).length,
    scopedOK: scoped.imageId === 'skills' && scoped.hitCount === after.stdout.paths.length,
    retained: scoped.hitCount, windows: windows.hitCount, excluded: other.hitCount,
    mappedOK: mounts.every(id => perSource.has(id)), mapped: mapped.length,
    empty: !ids.length
  };
}

const dir = await mkdtemp(join(tmpdir(), 'knolo-replay-'));
const rows = [];
try {
  for (const example of cases) rows.push(await compare(example, join(dir, 'bundle.json')));
} finally {
  await rmdir(dir);
}
const sum = field => rows.reduce((n, row) => n + Number(row[field]), 0);
const runs = field => sum(field) + '/' + rows.length;
const hits = field => sum(field) + '/' + sum('originalHits');
console.log('Recorded Windows example');
console.log('Verified and cited %d distinct receipts. Counts include repeated hits across cases.', seen.size);
console.log('Original: %s cases matched Windows and all hits. %s hits covered.', runs('originalOK'), hits('covered'));
console.log('PR #4166: %s cases matched. Retained %d/%d Windows hits. Excluded %d TrialAtlas hits.',
  runs('scopedOK'), sum('retained'), sum('windows'), sum('excluded'));
console.log('Both original receipts (reconstructed): %s cases account for both sources. %s hits covered.',
  runs('mappedOK'), hits('mapped'));
console.log('Zero hits in both packs: %d cases, %d originally cited the wrong source.',
  sum('empty'), rows.filter(row => row.empty && !row.originalOK).length);
