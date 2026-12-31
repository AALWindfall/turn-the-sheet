// SPDX-License-Identifier: Apache-2.0
import { file } from '../read-window.mjs';
import { archiveLimit } from '../receipt-map/archive.mjs';
import { checkQuote, checkQuoteArchive } from './inspect.mjs';

const MiB = 1024 * 1024;
let hint = 'Use node quote/check.mjs HIT.zip [--against SAVED.zip], STDOUT.json IMAGE.v5 BUNDLE.json or STDOUT.json --config TRUSTED_CONFIG.json';
try {
  const paths = process.argv.slice(2);
  const explain = text => { hint = text; };
  let result;
  if (paths.length === 1 || (paths.length === 3 && paths[1] === '--against')) {
    hint = 'Choose a sheet-hit ZIP from Receipt map or a sheet-pair ZIP from Quote check.';
    const current = file(paths[0], archiveLimit);
    hint = 'Check the previously reviewed ZIP.';
    result = await checkQuoteArchive(current, explain, paths.length === 3 ? file(paths[2], archiveLimit) : undefined);
  } else {
    if (paths.length !== 3) throw Error();
    hint = 'Check the three local files. Limit JSON to 4 MiB each and the image to 16 MiB.';
    const stdout = file(paths[0], 4 * MiB);
    const evidence = paths[1] === '--config'
      ? await (await import('./config.mjs')).fromConfig(stdout, paths[2], explain)
      : { image: file(paths[1], 16 * MiB), bundle: file(paths[2], 4 * MiB) };
    result = checkQuote({ stdout, ...evidence }, explain);
  }
  console.log(JSON.stringify(result, null, 2));
  if (!(result.ok ?? result.matched)) process.exitCode = 1;
} catch {
  console.error('Quote check stopped. ' + hint);
  process.exitCode = 2;
}
