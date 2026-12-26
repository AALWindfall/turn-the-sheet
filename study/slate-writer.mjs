// SPDX-License-Identifier: Apache-2.0
// Optional interoperability check. Everything is provided by the caller, no downloads.
// Invoke only if you trust this upstream revision. No third-party source redistributed here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFixtures } from './stream.mjs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { parseRow, transform } from '../slate.mjs';

const revision = '602555988edacb736039b8dd126f1c3963a1147b';
const hashes = {
  cell: '312fdac70833bc0747849a754f4b29cb6bbe964b9c641a17f7b05fed8b7f3f2c',
  symbols: '5352153a78b116b5df14a6857922c156845b47850cc4c615a35d6e295aa5a181',
  layout: '6795ea825d1b2d7f9ae160713afbffac8d82d4523f462794d7bdc7847e2a65ba',
};
const urls = {};
for (const [name, hash] of Object.entries(hashes)) {
  const src = readFileSync(join(process.argv[2], name + '.ts'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(createHash('sha256').update(src).digest('hex'), hash, 'Expected ' + name + '.ts at ' + revision);
  // Only the two relative import specifiers need rewriting for Node's built-in TS loader.
  const code = stripTypeScriptTypes(src).replace(
    /from '\.\/(cell|symbols)'/g,
    (_, key) => "from '" + urls[key] + "'"
  );
  urls[name] = 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
}
const { toWritingOrder } = await import(urls.layout);
const [summary, ...lines] = (await readFixtures())
  .replace(/^\ufeff/, '')
  .trim()
  .split(/\r?\n/)
  .map((v) => JSON.parse(v));
assert.equal(lines.length, summary.distinct);
let unique = 0,
  occurrences = 0,
  cells = 0,
  bottomRow = 0;
for (const { front, scan, dots, count } of lines) {
  if (dots !== 6) {
    bottomRow++;
    continue;
  }
  const row = parseRow(front, 6);
  const result = toWritingOrder(row.map((v) => (v ? { dots: v } : null))).map((s) => s.writeDots);
  assert.deepEqual(result, scan);
  assert.deepEqual(transform(row), scan);
  unique++;
  occurrences += count;
  cells += row.length;
}
console.log(JSON.stringify({ revision, unique, occurrences, cells, bottomRow }, null, 2));
