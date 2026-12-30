// SPDX-License-Identifier: Apache-2.0
// Run "node receipt-map/replay.mjs" after npm ci at the project root.
// No MCP process, live search, model or network is used here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as core from '@knolo/core';
import { runReceiptCli } from '../node_modules/@knolo/cli/bin/receipt.mjs';
import { replayWindows } from './recording.mjs';

const read = name => readFileSync(new URL('../' + name, import.meta.url));
const dir = await mkdtemp(join(tmpdir(), 'knolo-replay-'));
const file = join(dir, 'bundle.json');
const fresh = { flag: 'wx', mode: 0o600 };
const images = new Map();
async function check(image, bundle) {
  // Mount each original V5 independently. Give both CLI verbs a private
  // copy of those same pinned bytes, never a second read of the source.
  if (!images.has(image)) {
    const pack = join(dir, images.size + '.v5');
    const { stateRoot } = core.mountKnowledgeImageV5(image);
    await writeFile(pack, image, fresh);
    images.set(image, { pack, stateRoot });
  }
  const { pack, stateRoot } = images.get(image);
  await writeFile(file, bundle, fresh);
  try {
    const cli = verb => runReceiptCli([verb, file, '--pack', pack], { core, print() {} });
    const verify = await cli('verify');
    assert.equal(verify.stateRoot, stateRoot);
    return { verify, cite: await cli('cite') };
  } finally {
    await unlink(file);
  }
}

let result;
try {
  result = await replayWindows(read, check);
} finally {
  for (const { pack } of images.values()) await unlink(pack);
  await rmdir(dir);
}
const { receipts, cases, before, after, covered, total, retained, excluded, mapped, empty, unpairedEmpty } = result;
console.log('Recorded Windows example');
console.log('Verified and cited %d distinct receipts. Counts include repeated hits across cases.', receipts);
console.log('Original: %d/%d cases matched Windows and all hits. %d/%d hits covered.', before, cases, covered, total);
console.log('PR #4166: %d/%d cases matched. Retained %d/%d Windows hits. Excluded %d TrialAtlas hits.',
  after, cases, retained, total - excluded, excluded);
console.log('Both original receipts (reconstructed): %d/%d cases account for both sources. %d/%d hits covered.',
  cases, cases, mapped, total);
console.log('Zero hits in both packs: %d cases, %d originally cited the wrong source.', empty, unpairedEmpty);
