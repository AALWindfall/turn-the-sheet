// SPDX-License-Identifier: Apache-2.0
// Only the optional HTML build needs this folder's development dependency.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { basename, join } from 'node:path';
import { build } from 'esbuild-wasm';
import { inspect } from './inspect.mjs';

const root = fileURLToPath(new URL('./', import.meta.url));
const text = path => readFileSync(join(root,path),'utf8').replace(/\r\n/g,'\n');
assert.equal(JSON.parse(text('../node_modules/@knolo/core/package.json')).version, '6.2.4');
const names = ['../files.v5', '../receipt-spots.json', 'current.json', 'retest.json'];
const raw = names.map(f => readFileSync(join(root, f)));
const saved = JSON.parse(text('../evidence.json')).spots.cite;
const citation = Buffer.from(JSON.stringify(saved, null, 2) + '\n');
const { comparisons: [before, after], citationChecked } = await inspect(raw, { sample: true, citation });
assert.equal(citationChecked, true);
assert.equal(before.parsed, false);
assert.equal(after.parsed, true);
assert.deepEqual(after.pair, { left: 1, right: 4, site: 1 });
assert.equal(after.covered, false);
const files = Object.fromEntries(names.map((f, i) => [basename(f), raw[i].toString('base64')]));

async function script(entry) {
  const result = await build({
    absWorkingDir: root, entryPoints: [entry], write: false, bundle: true,
    minify: true, target: 'es2022', platform: 'browser', format: 'iife',
    legalComments: 'inline', metafile: true,
  });
  const inputs = Object.keys(result.metafile.inputs);
  for (const f of inputs) {
    if (f.includes('node_modules/')) assert.ok(f.startsWith('../node_modules/@knolo/core/dist/'));
  }
  const js = result.outputFiles[0].text;
  assert.doesNotMatch(js, /<\/script\b/i);
  return js;
}

const client = await script('app.mjs');
const notices = ['NOTICE', '../LICENSE', 'node_modules/esbuild-wasm/LICENSE.md']
  .map(f => text(f).trim()).join('\n\n')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const blocks = {
  CSS: text('paper.css'),
  NOTICE: notices,
  FILES: JSON.stringify(files),
  CITATION: citation.toString('base64'),
  ENGINE: await script('worker.mjs'),
  CLIENT: client,
  HASH: createHash('sha256').update(client).digest('base64'),
};
const html = text('page.html').replace(/@@([A-Z]+)@@/g, (_, id) => {
  assert.ok(Object.hasOwn(blocks,id));
  return blocks[id];
});
const output = join(root,'Check-the-rule.html');
if (process.argv[2] === '--check') {
  if (readFileSync(output,'utf8') !== html) throw new Error('Rebuild the receiver HTML.');
} else {
  assert.equal(process.argv.length, 2);
  writeFileSync(output,html);
}
console.log(basename(output), Buffer.byteLength(html), createHash('sha256').update(html).digest('hex'));
