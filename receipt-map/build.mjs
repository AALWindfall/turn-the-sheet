// SPDX-License-Identifier: Apache-2.0
// Produce one self-contained page. Installation and local searches use no CDN.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { worksheetImage } from './targets.mjs';
import { bundle } from '../browser-bundle.mjs';

const url = path => new URL(path, import.meta.url);
const read = path => readFileSync(url(path));
const text = path => read(path).toString('utf8').replaceAll('\r\n', '\n');
const sha = (bytes, format = 'hex') => createHash('sha256').update(bytes).digest(format);
const b64 = data => Buffer.from(data).toString('base64');
const prefix = name => 'receipt-map/' + name + '.mjs';
const code = await bundle(false, prefix('client'),
  ['lab-archive.mjs', 'window-logic.mjs', 'spots.mjs', 'slate.mjs', 'report.mjs', 'receipt-diff.mjs',
    ...['client', 'render', 'files', 'map', 'targets', 'lesson', 'lesson-view', 'inspection', 'reference'].map(prefix)]);
const worker = await bundle(true, prefix('worker'), [
  'local-search.mjs', 'memory-io.mjs', 'passage-plan.mjs', 'search-checked.mjs', 'window-logic.mjs',
  'lab-archive.mjs', 'spots.mjs', 'slate.mjs', 'report.mjs', 'receipt-diff.mjs',
  ...['worker', 'search', 'files', 'map', 'memory', 'verify', 'targets', 'lesson', 'archive', 'input'].map(prefix),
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
    slate: pinned('files.v5', worksheetImage),
  },
  policy: pinned('policy.json', policySha256), worker: b64(worker),
  LICENSE: b64(read('../LICENSE')), NOTICE: b64(read('../NOTICE')),
};
const mark = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 42" aria-hidden="true" fill="none"><path fill="#3049d3" d="M5 1h17l12 12v24a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4V5a4 4 0 0 1 4-4Z"/><path fill="#ffc451" d="M22 1v9a3 3 0 0 0 3 3h9Z"/><g fill="#fff"><circle cx="10.5" cy="12" r="2.6"/><circle cx="10.5" cy="21.5" r="2.6"/><circle cx="20" cy="31" r="2.6"/></g><g fill="#9eadff"><circle cx="20" cy="21.5" r="2.6"/><circle cx="10.5" cy="31" r="2.6"/></g></svg>';
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const blocks = {
  ICON: b64(mark), MARK: mark, CLIENT: code, HASH: sha(code, 'base64'),
  DATA: JSON.stringify(data), CSS: [text('page.css'), text('lesson.css'), text('inspection.css')].join('\n'),
  LESSON: text('lesson.html').trimEnd(), LICENSE: escape(text('../LICENSE')),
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
