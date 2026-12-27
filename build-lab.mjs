// SPDX-License-Identifier: Apache-2.0
// Builds one offline document. No CDN, dynamic import or external worker.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './receiver/node_modules/esbuild-wasm/lib/main.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const read = (p) => readFileSync(join(root, p));
const text = (p) => read(p).toString('utf8').replaceAll('\r\n', '\n');
const sha = (b, format = 'hex') => createHash('sha256').update(b).digest(format);
const pins = {
  "files.v5": "9bd0f6c0649229f1d5f5b2b4e94ab12b4403ac86dfca3c0ae084fafc3a9e80c8",
  "windows.v5": "1be1d3583d0fc9fbb7d34923d611a2a752edf2600672b55b3746b991a5edf501",
  "policy.json": "5193117425ca38a311831e83f98671c260bea6b1746d52b5fc6aa2d8b658ffd9",
  "questions.json": "c211deb08cdbaddd14252182a1a3fed36e54434fcd2848d46be754c15da07cec",
  "windows-questions.json": "01ca236712baad77d2debcf00922daefed4663da3625903f25809ead4b359db6",
  "LICENSE": "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30",
  "package-lock.json": "39a0c67cb9f491e1561fb2191ae62281440d91d27065696b00bb6bd560be0775",
  "receiver/package-lock.json": "3678bf0600d5ea2e588913c138ae77ccdfb3f2d5fcb4ab3736f9e20757882ccf",
  "study/package-lock.json": "1ec96837a6091b72469222b6a4e78e5265889996524f433d82b8b68497a430a3"
};
for (const [name, hash] of Object.entries(pins)) assert.equal(sha(read(name)), hash, name);

for (const [prefix, version] of [['', '0.2.2'], ['study/', '0.2.5']]) {
  for (const [name, v] of [['tools', version], ['core', '6.2.4']]) {
    const pkg = JSON.parse(text(prefix + 'node_modules/@knolo/' + name + '/package.json'));
    assert.equal(pkg.version, v);
    assert.equal(pkg.license, 'Apache-2.0');
  }
}
assert.equal(JSON.parse(text('node_modules/@knolo/cli/package.json')).version, '6.2.11');
assert.equal(JSON.parse(text('receiver/node_modules/esbuild-wasm/package.json')).version, '0.25.12');

async function bundle(worker) {
  const paths = ['node:crypto', 'node:path', 'node:os', 'node:fs/promises'];
  const options = worker ? {
    alias: Object.fromEntries(paths.map((p) => [p, './memory-io.mjs'])),
    define: { 'process.pid': '1' },
  } : {};
  const result = await build({
    absWorkingDir: root, entryPoints: [worker ? 'lab-worker.mjs' : 'lab-ui.mjs'],
    platform: 'browser', format: 'iife', bundle: true, write: false, metafile: true,
    target: 'es2022', minify: true, legalComments: 'inline', ...options,
  });
  assert.equal(result.outputFiles.length, 1);
  const { inputs, outputs } = result.metafile;
  assert.deepEqual(Object.values(outputs)[0].imports, []);
  const files = Object.keys(inputs).sort();
  const deps = files.filter((p) => p.includes('node_modules/'));
  const own = files.filter((p) => !deps.includes(p));
  assert.deepEqual(own, worker
    ? ['lab-engine.mjs', 'lab-worker.mjs', 'local-search.mjs', 'memory-io.mjs', 'passage-plan.mjs', 'scope-logic.mjs', 'search-checked.mjs', 'window-logic.mjs']
    : ['lab-archive.mjs', 'lab-copy.mjs', 'lab-editor.mjs', 'lab-ui.mjs', 'lab-view.mjs']);
  if (worker) {
    // Include every transitive input (path + byte hash) from the installed
    // upstream packages. Refuse stale or locally modified dependencies.
    assert.equal(deps.length, 181);
    assert.ok(deps.every((p) => /^(study\/)?node_modules\/@knolo\/(core|cli|tools)\//.test(p)));
    const digest = sha(deps.map((p) => p + ' ' + sha(read(p)) + '\n').join(''));
    assert.equal(digest, '3a036ddf8638751f66d7c9e82f2e6517e1bceea00d9a210e25efc674f8ba0c6f');
    const resolved = new Set(deps.flatMap((p) => inputs[p].imports
      .filter((i) => i.path === 'memory-io.mjs').map((i) => i.original)));
    assert.deepEqual(resolved, new Set(paths));
  } else {
    assert.equal(deps.length, 0);
  }
  const js = result.outputFiles[0].text;
  assert.ok(!/<\/script[\s>]/i.test(js) && !/\beval\s*\(|\bnew Function\s*\(/.test(js));
  return js;
}

const b64 = (data) => Buffer.from(data).toString('base64');
const client = await bundle(false);
const version = JSON.parse(text('package.json')).version;
assert.equal(version, JSON.parse(text('package-lock.json')).version);
const samples = {
  version, readers: Object.fromEntries(['package-lock.json', 'study/package-lock.json',
    'pin-passages.mjs', 'passage-plan.mjs', 'window-logic.mjs', 'live-readers.mjs', 'read-window.mjs',
    'receive.mjs', 'verify-scope.mjs', 'scope-logic.mjs', 'search-checked.mjs',
    'proof.mjs', 'mcp-scope.mjs', 'lab-copy.mjs', 'order.mjs']
    .map((file) => [file, sha(read(file))])),
  windows: { image: b64(read('windows.v5')), questions: JSON.parse(text('windows-questions.json')) },
  sheet: { image: b64(read('files.v5')), questions: JSON.parse(text('questions.json')) },
  policy: b64(read('policy.json')),
  notice: b64(read('NOTICE')), license: b64(read('LICENSE')),
  worker: b64(await bundle(true)),
};
const escape = (v) => v.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const blocks = {
  CLIENT: client, CSS: text('lab.css'), HASH: sha(client, 'base64'),
  FILES: JSON.stringify(samples).replaceAll('<', '\\u003c'),
  NOTICES: escape(text('NOTICE')), LICENSE: escape(text('LICENSE')),
  BUILDER: escape(text('receiver/node_modules/esbuild-wasm/LICENSE.md')),
};
const source = text('lab.html');
for (const name of Object.keys(blocks)) assert.equal(source.split('@@' + name + '@@').length, 2);
const page = source.replace(/@@([A-Z]+)@@/g, (_, key) => {
  assert.ok(Object.hasOwn(blocks, key));
  return blocks[key];
});
const output = 'Search-lab.html';
if (process.argv.length === 3 && process.argv[2] === '--check') {
  assert.equal(sha(read(output)), sha(page), 'Rebuild Search-lab.html');
} else {
  assert.equal(process.argv.length, 2);
  writeFileSync(join(root, output), page);
}
console.log(output, Buffer.byteLength(page), sha(page));
