// SPDX-License-Identifier: Apache-2.0
// Rebuild Start.html with the existing root and receiver lockfiles.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { catalog } from './catalog.mjs';
import { workerFor } from './bundle.mjs';

const file = name => new URL(name, import.meta.url);
const read = name => readFileSync(file(name));
const text = name => read(name).toString('utf8').replaceAll('\r\n', '\n');
const sha = (value, format = 'hex') => createHash('sha256').update(value).digest(format);
const data = value => JSON.stringify(value).replaceAll('<', '\\u003c');
const b64 = bytes => Buffer.from(bytes).toString('base64');
const version = path => JSON.parse(text(path + '/package.json')).version;
assert.equal(version('../node_modules/@knolo/cli'), '6.2.11');
assert.equal(version('../node_modules/@knolo/core'), '6.2.4');
assert.equal(version('../receiver/node_modules/esbuild-wasm'), '0.25.12');
const { rows, images } = catalog();
const worker = await workerFor(rows);
const banner = [
  'Turn the Sheet | Local receipt review | Apache-2.0',
  'Rebuild from guide/ with node guide/build.mjs',
  'The browser uses the upstream Knolo CLI receipt commands with in-memory I/O.',
  'KnoLo Core | Copyright (c) 2025 Sam Paniagua',
  text('../NOTICE'), text('../LICENSE'), text('../receiver/node_modules/esbuild-wasm/LICENSE.md'),
].join('\n\n').split('\n').map(line => ('// ' + line).trimEnd()).join('\n');
const runner = text('replay.js');
assert.equal(runner.split('@@WORKER@@').length, 2);
const script = [banner, runner.replace('@@WORKER@@', () => data(worker)), text('client.js')].join('\n');
assert.ok(!/<\/script[\s>]/i.test(script) && !/\b(eval|Function|fetch|WebSocket|importScripts)\s*\(/.test(script));
const style = text('style.css');
const icon = name => text(name + '.svg').trim();
const blocks = {
  ICON: b64(icon('mark')), MARK: icon('mark'), SHEET: icon('sheet'), PAIR: icon('pair'), QUOTE: icon('quote'),
  SCRIPTHASH: sha(script, 'base64'), STYLEHASH: sha(style, 'base64'), STYLE: style, SCRIPT: script,
  RECORDS: data(rows), PAYLOAD: data(Object.fromEntries(Object.entries(images).map(([id, bytes]) => [id, b64(bytes)]))),
  VERSION: version('..'), ZIP: 'https://github.com/AALWindfall/turn-the-sheet/archive/refs/heads/main.zip',
  LICENSE: 'LICENSE', NOTICE: 'NOTICE',
};
const page = text('index.html').replace(/@@([A-Z]+)@@/g, (_, token) => {
  assert.ok(Object.hasOwn(blocks, token), token);
  const value = blocks[token];
  delete blocks[token];
  return value;
});
assert.deepEqual(Object.keys(blocks), []);
assert.ok(!page.includes('@@') && !page.includes('\r'));
assert.equal(page.split('<script').length, 4);
assert.ok(page.includes('<script>' + script + '</script>') && page.includes('<style>' + style + '</style>'));
assert.ok(page.includes("worker-src blob:") && page.includes("connect-src 'none'"));
const output = '../Start.html';
if (process.argv.length === 3 && process.argv[2] === '--check') {
  assert.equal(sha(read(output)), sha(page), 'Rebuild Start.html');
} else {
  assert.equal(process.argv.length, 2);
  writeFileSync(file(output), page);
}
console.log('Start.html', Buffer.byteLength(page), sha(page));
