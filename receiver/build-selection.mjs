// SPDX-License-Identifier: Apache-2.0
// Only the optional HTML build needs this folder's development dependency.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { basename, join } from 'node:path';
import { build } from 'esbuild-wasm';
import { reviewSelection } from './selection.mjs';

const root = fileURLToPath(new URL('./', import.meta.url));
const text = path => readFileSync(join(root,path),'utf8').replace(/\r\n/g,'\n');
assert.equal(JSON.parse(text('../node_modules/@knolo/core/package.json')).version, '6.2.4');
const pins = {
  "dispatch-first.json": "cbe31e5f39f0e20c8f42eab21f012c94dd94fd798e7c6628ad5576987f95e82b",
  "dispatch-full.json": "2141a66d7fc399e665a9f9aff2fc6b994f3e2421483685650927d315e2d7e0b4",
  "dispatch-review.json": "d7101d0a77f93d1f9eda9bc6ed7d407e5ba60b5d0704c1e84a594e8b971d32da",
  "dispatch-short.json": "2cf58df8d013ae6c959aa315bb4801ae1d241b2cff0c6ae4c732941355f6025e",
  "dispatch.cite.json": "1221ced000d4dba6d86c0797b8a2ec6dd56673f982edfd59467ac2117c1623a4",
  "dispatch.v5": "235bac6af3ba53639991c216e567477a22d08742ea60cf89a183590cc6ee924b"
};
const read = name => readFileSync(join(root, name));
const files = {};
for (const [name, hash] of Object.entries(pins)) {
  const data = read(name);
  assert.equal(createHash('sha256').update(data).digest('hex'), hash);
  files[name] = { hash, data: data.toString('base64') };
}
const citation = read('dispatch.cite.json');
for (const [label, missing] of [['first', 30], ['short', 3], ['full', 0]]) {
  const input = ['dispatch.v5', 'dispatch-review.json', 'dispatch-' + label + '.json'].map(read);
  const { hashes: expected } = await reviewSelection(input, { citation });
  for (const start of [34, 87]) {
    const pick = { entry: 2, start, end: start + 10 };
    const result = await reviewSelection(input, { citation, expected, pick });
    assert.equal(result.row.missing, start === 34 ? 0 : missing);
    assert.equal(result.selected.start, start === 34 ? 51 : 165);
    assert.equal(result.selected.end, start === 34 ? 81 : 195);
    assert.ok(!result.queryChanged && result.relation === 'differentId');
  }
}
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

const client = await script('selection-app.mjs');
const notices = 'Fictional dispatch log and verified local searches. See SELECT.md for reproduction.\n\n' + ['NOTICE', '../LICENSE', 'node_modules/esbuild-wasm/LICENSE.md']
  .map(f => text(f).trim()).join('\n\n')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const blocks = {
  CSS: text('selection.css'),
  NOTICE: notices,
  FILES: JSON.stringify(files),
  ENGINE: await script('selection-worker.mjs'),
  CLIENT: client,
  HASH: createHash('sha256').update(client).digest('base64'),
};
const html = text('selection.html').replace(/@@([A-Z]+)@@/g, (_, id) => {
  assert.ok(Object.hasOwn(blocks,id));
  return blocks[id];
});
const output = join(root,'Select-a-passage.html');
if (process.argv[2] === '--check') {
  if (readFileSync(output,'utf8') !== html) throw new Error('Rebuild the receiver HTML.');
} else {
  assert.equal(process.argv.length, 2);
  writeFileSync(output,html);
}
console.log(basename(output), Buffer.byteLength(html), createHash('sha256').update(html).digest('hex'));
