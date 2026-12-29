// SPDX-License-Identifier: Apache-2.0
// No paths, programs or URLs from the documents are followed.
import assert from 'node:assert/strict';
import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { file } from '../read-window.mjs';
import { audit } from './verify.mjs';
import { verifyEvidence } from './evidence.mjs';

const MiB = 1024 * 1024;
let hint = 'Use node receipt-map/check.mjs DIRECTORY CAPTURE_SHA256 [--display FILE] [--top N]';
try {
  const [dir, digest, ...args] = process.argv.slice(2);
  assert.ok(dir && digest && /^[a-f0-9]{64}$/i.test(digest));
  let top, custom;
  while (args.length) {
    const [key, value] = args.splice(0, 2);
    assert.ok(value && !value.startsWith('-'));
    if (key === '--display' && custom === undefined) custom = value;
    else if (key === '--top' && top === undefined && /^[1-9][0-9]{0,3}$/.test(value) && +value <= 1000) top = +value;
    else assert.fail();
  }

  hint = 'Check the folder and the independently retained digest of capture.json.';
  assert.ok(lstatSync(dir).isDirectory());
  const original = file(join(dir, 'capture.json'), 4 * MiB);
  const result = await audit(original, digest, top, {
    hint: text => { hint = text; },
    readPairs: length => Array.from({ length }, (_, i) => {
      const n = i + 1;
      hint = 'Check the files for source ' + n + '.';
      const image = file(join(dir, 'pack-' + n + '.v5'), 16 * MiB);
      const bundle = file(join(dir, 'receipt-' + n + '.json'), 4 * MiB);
      return { image, bundle };
    }),
    readDisplay: () => file(custom ?? join(dir, 'display.json'), 4 * MiB),
    verify: verifyEvidence,
  });
  // Report positions and issue codes only. Queries, IDs and excerpts may be private.
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
} catch {
  console.error('Check stopped. ' + hint);
  process.exitCode = 2;
}
