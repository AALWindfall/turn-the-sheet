// Offline build. Measurements come from mount-study.json. This file runs no searches.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const file = name => new URL(name, import.meta.url);
const read = name => readFileSync(file(name), 'utf8').replace(/\r\n?/g, '\n');
const args = process.argv.slice(2);
assert(args.length === 0 || (args.length === 1 && args[0] === '--check'),
  'Usage: node build-order.mjs [--check]');
const data = JSON.parse(read('mount-study.json'));
const { version, tools, mcp, limit, maxExcerptBytes, chapters, rows } = data;
assert.deepEqual([version, tools, mcp, limit, maxExcerptBytes], [1, '0.2.5', '0.2.4', 8, 1600]);
assert.equal(rows.length, 50);
assert.deepEqual(rows.map(row => row.id), Array.from({ length: 50 }, (_, i) => 'Q' + String(i+1).padStart(2, '0')));
assert(rows.every((row, i) => (row.expected === null) === (i >= 40)));
for (const chapter of Object.values(chapters)) {
  assert(typeof chapter.title === 'string' && chapter.title.trim());
  assert(typeof chapter.cn === 'string' && chapter.cn.trim());
  assert(Number.isInteger(chapter.size) && chapter.size > 0);
}
for (const { id, query, expected, windowsHits, sections, ranks } of rows) {
  assert(/^Q\d+$/.test(id) && typeof query === 'string' && query.trim(), id);
  assert(expected === null || Object.hasOwn(chapters, expected), id);
  assert(Number.isInteger(windowsHits) && windowsHits >= 0 && windowsHits <= limit, id);
  assert(Array.isArray(sections) && sections.length <= limit, id);
  assert(sections.every(key => Object.hasOwn(chapters, key)), id);
  const rank = sections.indexOf(expected) + 1 || null;
  assert.deepEqual(ranks, {
    alone: rank, windowsFirst: rank && windowsHits + rank, playbookFirst: rank,
  }, `Check recorded ranks against source order for ${id}`);
}
// Q22's measured, complete excerpt is described in the study notes.
assert.equal(rows[21].expected, 'cpresult');
assert.equal(chapters.cpresult.size, 811);
assert.deepEqual(rows[21].ranks, { alone: 1, windowsFirst: 7, playbookFirst: 1 });
assert.equal(rows[21].sections.length, 8);
assert.deepEqual(rows.filter(row => row.expected && !row.ranks.alone).map(row => row.id), ['Q10']);
const json = JSON.stringify(data).replaceAll('<', '\\u003c');
const script = `'use strict';\nconst study = ${json};\n${read('order-page.js')}`;
assert(!/<\/script/i.test(script));
const checksum = createHash('sha256').update(script).digest('base64');
const html = read('order-page.html').replace('ORDER_SHA256', checksum)
  .replace('/* ORDER_SCRIPT */', () => script);
assert(html.includes(`'sha256-${checksum}'`) && html.includes(`<script>${script}</script>`));
const output = 'Mount-order.html';
if (args.length) {
  if (read(output) !== html) throw new Error(`${output} differs. Run node build-order.mjs`);
} else {
  writeFileSync(file(output), html);
}
console.log(`${args.length ? 'Checked' : 'Built'} ${output} from ${rows.length} recorded queries.`);
