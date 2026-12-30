// SPDX-License-Identifier: Apache-2.0
import { file } from '../read-window.mjs';
import { checkQuote } from './inspect.mjs';

const MiB = 1024 * 1024;
let hint = 'Use node quote/check.mjs STDOUT.json IMAGE.v5 BUNDLE.json or STDOUT.json --config TRUSTED_CONFIG.json';
try {
  const paths = process.argv.slice(2);
  if (paths.length !== 3) throw Error();
  hint = 'Check the three local files. Limit JSON to 4 MiB each and the image to 16 MiB.';
  const stdout = file(paths[0], 4 * MiB);
  const explain = text => { hint = text; };
  const evidence = paths[1] === '--config'
    ? await (await import('./config.mjs')).fromConfig(stdout, paths[2], explain)
    : { image: file(paths[1], 16 * MiB), bundle: file(paths[2], 4 * MiB) };
  const result = checkQuote({ stdout, ...evidence }, explain);
  console.log(JSON.stringify(result, null, 2));
  if (!result.matched) process.exitCode = 1;
} catch {
  console.error('Quote check stopped. ' + hint);
  process.exitCode = 2;
}
