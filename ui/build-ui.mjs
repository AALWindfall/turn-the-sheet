// SPDX-License-Identifier: Apache-2.0
// Rebuild the offline HTML from this repository. Run with --check to compare.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { positionStyles } from '../reader.mjs';
const location = (f) => new URL(f, import.meta.url);
const read = (f) => readFileSync(location(f), 'utf8').replace(/\r\n/g, '\n');
const embedded = (f) =>
  read('../' + f + '.mjs')
    .replace(/^import [^;]+;\n/gm, '')
    .replace(/^export /gm, '');
const records = {
  pin: JSON.parse(read('../pin.json')),
  reads: JSON.parse(read('../study/reads.json')),
  evidence: JSON.parse(read('../evidence.json')),
  guide: read('../field-guide.md')
    .trim()
    .split(/\n+(?=# )/u),
};
function asset(name, expected) {
  const bytes = readFileSync(location('../' + name));
  if (createHash('sha256').update(bytes).digest('hex') !== expected) throw Error('Digest mismatch for ' + name);
  return bytes.toString('base64');
}
records.files = { 'files.v5': asset('files.v5', records.pin.sha256) };
for (const [key, entry] of Object.entries(records.evidence)) {
  const name = 'receipt-' + key + '.json';
  if (!/^[a-z]+$/.test(key) || entry.filename !== name) throw Error('Unexpected receipt name');
  records.files[name] = asset(name, entry.cite.bundleSha256.slice(7));
}
for (const [key, pair] of Object.entries(records.reads)) {
  if (!['tools', 'short', 'control'].includes(key) || pair.length !== 2) throw Error('Unknown search pair');
  for (const [i, item] of pair.entries()) {
    const name = key + '-' + ['0.2.2', '0.2.5'][i] + '.json';
    if (item.file !== name) throw Error('Unexpected comparison file');
    records.files[name] = asset('study/' + name, item.sha256);
  }
}
const parts = {
  STYLES: [read('ui.css'), positionStyles, read('observe.css'), read('lookups.css')].join('\n'),
  KERNEL: embedded('slate'),
  REPORT: embedded('report'),
  COMPARE: embedded('receipt-diff'),
  SPOTS: embedded('spots'),
  DRIFT: embedded('drift'),
  CROSSCHECK: embedded('crosscheck'),
  READER: embedded('reader'),
  APP: ['labels.js', 'interact.js', 'observe.js', 'tour.js', 'pef.js', 'integrity.js', 'lookups.js', 'start.js']
    .map(read)
    .join('\n'),
  EVIDENCE: JSON.stringify(records).replace(/</g, '\\u003c'),
};
const html = read('interface.html').replace(/\/\*([A-Z]+)\*\//g, (_, k) => {
  if (!Object.hasOwn(parts, k) || /<\/script/i.test(parts[k])) throw Error('Invalid inline block ' + k);
  return parts[k];
});
const name = '../Turn-the-Sheet.html';
if (process.argv[2] === '--check') {
  if (read(name) !== html) throw Error('Regenerate the page with npm run build');
} else writeFileSync(location(name), html);
console.log('Standalone page · ' + Buffer.byteLength(html) + ' bytes');
