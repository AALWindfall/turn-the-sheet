// SPDX-License-Identifier: Apache-2.0
// Build entry for review.mjs at the project root. All Knolo receipt operations
// use the same single-job memory adapter as the browser. The only real reads
// are bounded copies of named local files. No paths are taken from JSON.
import assert from 'node:assert/strict';
import { runReceiptCli } from '../node_modules/@knolo/cli/bin/receipt.mjs';
import * as core from './core.mjs';
import { clear } from '../memory-io.mjs';
import { file } from '../read-file.mjs';
import { checkQuote, checkQuoteArchive } from '../quote/inspect.mjs';
import { archiveLimit } from '../receipt-map/archive.mjs';
import { checkDirectory } from '../receipt-map/check-files.mjs';
import { stage } from '../receipt-map/memory.mjs';
import { verifyResponse } from '../receipt-map/verify.mjs';
import { reviewExamples } from './samples.mjs';

const MiB = 1024 * 1024;
const usage = [
  'node review.mjs',
  'node review.mjs DIRECTORY_OR_ZIP REFERENCE',
  'node review.mjs DIRECTORY_OR_ZIP CAPTURE_SHA256 [--top N] [--worksheet]',
  'node review.mjs --quote HIT.zip [--against SAVED.zip]',
  'node review.mjs --quote OUTPUT.json IMAGE.v5 RECEIPT.json',
  'A reference like worksheet:2:CAPTURE_SHA256 includes scope and row limit.',
  'Use delivery or worksheet, 1 to 1000 or all, then the 64 hex digits.',
  'Use --display FILE only with a directory to compare a separate handoff.',
  'For the recorded examples, extract the full project ZIP and keep its layout.',
  'For your own files, only a trusted copy of review.mjs is required.',
  'Use --worksheet only for the original worksheet question and image.',
  'For a handoff, use the capture digest and row limit you kept separately.',
  'Exit 0 = matched, 1 = mismatch or insufficient text, 2 = could not check.',
].join('\n');

async function verify(image, bundle) {
  const { dir, pack, file: name } = await stage(0, image, bundle);
  const cli = verb => runReceiptCli([verb, name, '--pack', pack],
    { cwd: dir, homeDir: dir, core, print() {} });
  return { verify: await cli('verify'), cite: await cli('cite') };
}

async function command(args, explain) {
  if (args.length === 0) {
    // The recordings are fixtures, never inferred from the current directory.
    const cache = new Map();
    const read = name => {
      if (!cache.has(name)) cache.set(name, file(new URL(name, import.meta.url), 16 * MiB));
      return cache.get(name);
    };
    explain('For the example replay, extract the project ZIP and keep review.mjs beside pin.json. ' +
      'To check your own files, use node review.mjs --help.');
    read('pin.json');
    return reviewExamples(read, verify, explain);
  }
  if (args.length === 1 && args[0] === '--help') {
    console.log(usage);
    return;
  }
  let result, ok;
  if (args[0] === '--quote') {
    if (args.length === 2 || (args.length === 4 && args[2] === '--against')) {
      explain('Choose an original single-hit ZIP with up to 16 MiB of content.');
      const current = file(args[1], archiveLimit);
      explain('Check the previously reviewed ZIP.');
      result = await checkQuoteArchive(current, explain, args.length === 4 ? file(args[3], archiveLimit) : undefined);
    } else {
      assert.equal(args.length, 4);
      explain('Check the three local files. The limits are 4 MiB per JSON and 16 MiB per image.');
      const stdout = file(args[1], 4 * MiB);
      const image = file(args[2], 16 * MiB);
      const bundle = file(args[3], 4 * MiB);
      result = checkQuote({ stdout, image, bundle }, explain);
    }
    ok = result.ok ?? result.matched;
  } else {
    assert.ok(!args[0].startsWith('--'));
    const check = (response, pairs, query) => verifyResponse(response, pairs, query, stage);
    result = await checkDirectory(args, check, explain);
    ok = result.ok;
  }
  console.log(JSON.stringify(result, null, 2));
  if (!ok) process.exitCode = 1;
}

let hint = 'Use node review.mjs --help for supported inputs.';
try {
  await command(process.argv.slice(2), text => { hint = text; });
} catch {
  // Exception text, filenames, queries, excerpts and IDs are private.
  console.error('Check stopped. ' + hint);
  process.exitCode = 2;
} finally {
  clear();
}
