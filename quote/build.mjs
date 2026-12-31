// SPDX-License-Identifier: Apache-2.0
// One local HTML file. Reconstruct the archived files and check all pinned
// build inputs. No network, dynamic import or external asset at runtime.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { build } from '../receiver/node_modules/esbuild-wasm/lib/main.js';
import { archive } from '../lab-archive.mjs';
import { framework, inputs, python, records } from './data.mjs';
import { experiment } from './cases.mjs';

const file = name => new URL(name, import.meta.url);
const read = name => readFileSync(file(name));
const text = name => read(name).toString('utf8').replaceAll('\r\n', '\n');
const sha = (x, format = 'hex') => createHash('sha256').update(x).digest(format);
const b64 = x => Buffer.from(x).toString('base64');
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const root = import.meta.dirname;
const own = ['worker.mjs', 'cases.mjs', 'inspect.mjs', 'packet.mjs', 'originals.mjs', '../lab-archive.mjs', '../receipt-map/map.mjs',
  '../receipt-map/files.mjs', '../receipt-map/archive.mjs', '../window-logic.mjs'];

async function pack(entry) {
  const result = await build({
    absWorkingDir: root, entryPoints: [entry], platform: 'browser',
    format: 'iife', target: 'es2022', legalComments: 'inline',
    bundle: true, minify: true, write: false, metafile: true,
  });
  assert.equal(result.outputFiles.length, 1);
  const { inputs, outputs } = result.metafile;
  assert.deepEqual(Object.values(outputs)[0].imports, []);
  const files = Object.keys(inputs).sort();
  const deps = files.filter(p => p.includes('node_modules/'));
  const worker = entry === 'worker.mjs';
  assert.deepEqual(files.filter(p => !deps.includes(p)), worker ? own.slice().sort() : [entry]);
  if (worker) {
    assert.ok(deps.length && deps.every(p => p.startsWith('../node_modules/@knolo/core/dist/')));
    const hash = sha(deps.map(p => p + ' ' + sha(read(p)) + '\n').join(''));
    assert.equal(hash, '592ef5ff4105417a0a076d98d8d029c5972153203a3cc10201775e3e6e82b873');
  } else assert.equal(deps.length, 0);
  const js = result.outputFiles[0].text;
  assert.ok(!/<\/script[\s>]/i.test(js) && !/\beval\s*\(|\bnew Function\s*\(/.test(js));
  return js;
}

assert.equal(JSON.parse(text('../node_modules/@knolo/core/package.json')).version, '6.2.4');
assert.equal(JSON.parse(text('../receiver/node_modules/esbuild-wasm/package.json')).version, '0.25.12');
const zipHashes = {
  js: '2f8effb3ce057dff339fc486788bb600ce4fb0ffe4496771ff0389dd4e665a21',
  python: '459b9fd4a2038c513079fcf9071a8ba590d7f0b60da15ece19fadf17bb24c718',
};
for (const [key, set] of Object.entries({ js: records, python })) {
  assert.equal(experiment(set).receipts, 10);
  const entries = [...set.files].map(([name, data]) => ({ name, data }));
  assert.equal(sha(new Uint8Array(await archive(entries, 'quote').arrayBuffer())), zipHashes[key]);
}
const worker = await pack('worker.mjs');
const client = await pack('client.mjs');
const mark = text('mark.svg').trim();
const data = {
  inputs: Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, b64(v)])),
  framework: b64(framework), worker: b64(worker), zipHashes,
};
const payload = JSON.stringify(data);
assert.equal(client.split('__INPUT_DIGEST__').length, 2);
const script = client.replace('__INPUT_DIGEST__', sha(payload));
const blocks = {
  HASH: sha(script, 'base64'), CLIENT: script, CSS: text('page.css'),
  MARK: mark, ICON: b64(mark), DATA: payload, NOTICE: escape(text('../NOTICE')),
  LICENSE: escape(text('../LICENSE')), BUILDER: escape(text('../receiver/node_modules/esbuild-wasm/LICENSE.md')),
};
const html = text('page.html').replace(/@@([A-Z]+)@@/g, (_, key) => {
  assert.ok(Object.hasOwn(blocks, key));
  const value = blocks[key];
  delete blocks[key];
  return value;
});
assert.deepEqual(Object.keys(blocks), []);
assert.equal(html.split('<script').length, 3);
const output = '../Quote-check.html';
if (process.argv.length === 3 && process.argv[2] === '--check') {
  assert.equal(sha(read(output)), sha(html), 'Rebuild Quote-check.html');
} else {
  assert.equal(process.argv.length, 2);
  writeFileSync(file(output), html);
}
console.log('Quote-check.html', Buffer.byteLength(html), sha(html));
