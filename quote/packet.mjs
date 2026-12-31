// SPDX-License-Identifier: Apache-2.0
// Shared by the two public recordings and the synthetic live smoke. Keep
// the original stdout, even when the receipt it names contains zero hits.
import { archive } from '../lab-archive.mjs';

export function printedPair({ stdout, image, bundle }, label, license, notice) {
  const note = 'Turn the Sheet / ' + label +
    '\nOriginal stdout and the image and redacted receipt named by its printed ID.\n' +
    'The receipt may have zero hits. The policy and question are synthetic.\n' +
    'Check with a trusted copy of Quote-check.html or node review.mjs --quote HIT.zip (1.13+).\n';
  return archive([
    { name: 'stdout.json', data: stdout }, { name: 'image.v5', data: image },
    { name: 'receipt.json', data: bundle }, { name: 'README.txt', data: new TextEncoder().encode(note) },
    { name: 'LICENSE', data: license }, { name: 'NOTICE', data: notice },
  ], 'hit');
}
