// SPDX-License-Identifier: Apache-2.0
// No paths, programs or URLs from the documents are followed.
import assert from 'node:assert/strict';
import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { file } from '../read-file.mjs';
import { parse } from './files.mjs';
import { readWorksheet } from './lesson.mjs';
import { worksheet, worksheetImage } from './targets.mjs';
import { audit } from './verify.mjs';

const MiB = 1024 * 1024;

// The installed and portable commands use the same parser, policy and report.
// The injected verifier only decides how the receipt CLI reads its input bytes.
export async function checkDirectory(parameters, verifyEvidence, explain) {
  const [dir, digest, ...args] = parameters;
  assert.ok(dir && digest && /^[a-f0-9]{64}$/i.test(digest));
  let top, custom, display, lesson = false;
  while (args.length) {
    if (!lesson && args[0] === '--worksheet') {
      lesson = true;
      args.shift();
      continue;
    }
    const [key, value] = args.splice(0, 2);
    assert.ok(value && !value.startsWith('-'));
    if (key === '--display' && custom === undefined) custom = value;
    else if (key === '--top' && top === undefined && /^[1-9][0-9]{0,3}$/.test(value) && +value <= 1000) top = +value;
    else assert.fail();
  }

  explain('Check the folder and the independently retained digest of capture.json.');
  assert.ok(lstatSync(dir).isDirectory());
  const original = file(join(dir, 'capture.json'), 4 * MiB);
  const delivery = await audit(original, digest, top, {
    hint: explain,
    readPairs: length => Array.from({ length }, (_, i) => {
      const n = i + 1;
      explain('Check the files for source ' + n + '.');
      const image = file(join(dir, 'pack-' + n + '.v5'), 16 * MiB);
      const bundle = file(join(dir, 'receipt-' + n + '.json'), 4 * MiB);
      return { image, bundle };
    }),
    readDisplay: () => {
      display = file(custom ?? join(dir, 'display.json'), 4 * MiB);
      return display;
    },
    verify: verifyEvidence,
  });
  if (!lesson) return delivery;
  explain('Use the Worksheet search and its original pinned worksheet image.');
  return checkWorksheet(delivery, original, display);
}

// Do not reopen files after verification. Process only the exact delivered prefix.
export function checkWorksheet(delivery, original, display) {
  const { query, response, pins } = parse(original);
  const index = response.receipts.findIndex(r => r.imageId === 'slate');
  assert.ok(query === worksheet && pins[index]?.image === worksheetImage);
  const request = delivery.ok ? readWorksheet(parse(display).rows) : null;
  return { ok: request?.state === 'ask', delivery, request };
}
