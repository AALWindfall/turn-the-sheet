// SPDX-License-Identifier: Apache-2.0
import { checkDirectory } from './check-files.mjs';
import { verifyEvidence } from './evidence.mjs';

let hint = 'Use node receipt-map/check.mjs DIRECTORY CAPTURE_SHA256 [--display FILE] [--top N] [--worksheet]';
try {
  const result = await checkDirectory(process.argv.slice(2), verifyEvidence, text => { hint = text; });
  // Never print queries, IDs, excerpts or paths.
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
} catch {
  console.error('Check stopped. ' + hint);
  process.exitCode = 2;
}
