// SPDX-License-Identifier: Apache-2.0
// Create a local test config for the bundled examples. Keep absolute paths
// out of downloads. Never trust a host config supplied with a receipt.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const examples = {
  windows: {
    image: 'windows.v5', id: 'skills',
    sha256: '1be1d3583d0fc9fbb7d34923d611a2a752edf2600672b55b3746b991a5edf501',
    stateRoot: 'sha256-7153fda65e6f30a877e62f35954f52275f0a2037062c782c1cabe66545f0903c',
  },
  sheet: {
    image: 'files.v5', id: 'slate',
    sha256: '9bd0f6c0649229f1d5f5b2b4e94ab12b4403ac86dfca3c0ae084fafc3a9e80c8',
    stateRoot: 'sha256-20588febb4d54f7d98ae1150f56d8033a2185e59895cf1ebfe2e99117e1ab8f2',
  },
};
function checked(name, digest) {
  const path = fileURLToPath(new URL(name, import.meta.url));
  assert.ok(lstatSync(path).isFile());
  assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), digest);
  return path;
}

try {
  const [example, count, cap, output] = process.argv.slice(2);
  assert.ok(process.argv.length === 6 && (example === 'both' || Object.hasOwn(examples, example)));
  assert.match(count, /^[1-8]$/);
  assert.match(cap, /^[1-9][0-9]{0,3}$/);
  assert.ok(Number(cap) <= 8192 && output && !output.startsWith('-'));
  const choices = example === 'both' ? [examples.windows, examples.sheet] : [examples[example]];
  const policyPath = checked('policy.json', '5193117425ca38a311831e83f98671c260bea6b1746d52b5fc6aa2d8b658ffd9');
  const config = {
    agentId: 'reviewer', auditDir: resolve(output + '.audit'),
    maxHits: Number(count), maxExcerptBytes: Number(cap),
    mounts: choices.map(({ image, id, sha256, stateRoot }) => ({
      id, path: checked(image, sha256), policyPath, principal: 'box:reader', agents: ['reviewer'], sha256, stateRoot,
    })),
  };
  writeFileSync(output, JSON.stringify(config, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.error('Test config saved. It contains local paths. Keep it private.');
} catch {
  console.error('Check the example, limits, pinned files and unused output name.');
  console.error('Usage: node lab-config.mjs windows|sheet|both MAX_HITS MAX_BYTES NEW_FILE');
  process.exitCode = 2;
}
