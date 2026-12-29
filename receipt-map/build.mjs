// SPDX-License-Identifier: Apache-2.0
// Produce one self-contained page. Installation and local searches use no CDN.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { bundle } from '../browser-bundle.mjs';

const url = path => new URL(path, import.meta.url);
const read = path => readFileSync(url(path));
const text = path => read(path).toString('utf8').replaceAll('\r\n', '\n');
const sha = (bytes, format = 'hex') => createHash('sha256').update(bytes).digest(format);
const b64 = data => Buffer.from(data).toString('base64');
const prefix = name => 'receipt-map/' + name + '.mjs';
const code = await bundle(false, prefix('client'),
  ['lab-archive.mjs', 'window-logic.mjs', ...['client', 'render', 'files', 'map', 'targets'].map(prefix)]);
const worker = await bundle(true, prefix('worker'), [
  'local-search.mjs', 'memory-io.mjs', 'passage-plan.mjs', 'search-checked.mjs', 'window-logic.mjs',
  ...['worker', 'search', 'files', 'map', 'memory', 'verify', 'targets'].map(prefix),
]);
const recording = read('recording.json');
assert.equal(sha(recording), '7827708a65a146a57f80b60057284ff8b6c4858c13f2e25030cb0a0c3a74781a');
const { packs, policySha256 } = JSON.parse(recording);
const pinned = (file, digest) => {
  const data = read('../' + file);
  assert.equal(sha(data), digest);
  return b64(data);
};
const data = {
  images: {
    trialatlas: pinned('trialatlas.v5', packs.trialatlas.sha256),
    skills: pinned('windows.v5', packs.skills.sha256),
    slate: pinned('files.v5', '9bd0f6c0649229f1d5f5b2b4e94ab12b4403ac86dfca3c0ae084fafc3a9e80c8'),
  },
  policy: pinned('policy.json', policySha256), worker: b64(worker),
  LICENSE: b64(read('../LICENSE')), NOTICE: b64(read('../NOTICE')),
};
const mark = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 40" fill="none" stroke="#005c48" stroke-width="1.8" aria-hidden="true">' +
  '<path d="M3 2h17l9 9v27H3zM20 2v9h9"/>' +
  [0, 1, 2, 3, 4, 5].map(i => '<circle cx="' + (10 + (i%2)*10) + '" cy="' +
    (14 + Math.floor(i/2)*7.7) + '" r="1.9" fill="' + ([0, 2, 5].includes(i) ? '#005c48' : 'none') + '"/>').join('') + '</svg>';
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const blocks = {
  ICON: b64(mark), MARK: mark, CLIENT: code, HASH: sha(code, 'base64'),
  DATA: JSON.stringify(data), CSS: text('page.css'), LICENSE: escape(text('../LICENSE')),
  NOTICE: escape(text('../NOTICE')), BUILDER: escape(text('../receiver/node_modules/esbuild-wasm/LICENSE.md')),
};
const page = text('page.html').replace(/@@([A-Z]+)@@/g, (_, k) => {
  assert.ok(Object.hasOwn(blocks, k));
  const v = blocks[k];
  delete blocks[k];
  return v;
});
assert.deepEqual(Object.keys(blocks), []);
const output = '../Receipt-map.html';
if (process.argv.length === 3 && process.argv[2] === '--check') {
  assert.equal(sha(read(output)), sha(page), 'Rebuild Receipt-map.html');
} else {
  assert.equal(process.argv.length, 2);
  writeFileSync(url(output), page);
}
console.log('Receipt-map.html', Buffer.byteLength(page), sha(page));
