// SPDX-License-Identifier: Apache-2.0
// Shared build for the two local search pages. Verify the same upstream inputs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './receiver/node_modules/esbuild-wasm/lib/main.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const read = (p) => readFileSync(join(root, p));
const sha = (b, format = 'hex') => createHash('sha256').update(b).digest(format);
export async function bundle(worker, entry, expected) {
  const paths = ['node:crypto', 'node:path', 'node:os', 'node:fs/promises'];
  const options = worker ? {
    alias: Object.fromEntries(paths.map((p) => [p, './memory-io.mjs'])),
    define: { 'process.pid': '1' },
  } : {};
  const result = await build({
    absWorkingDir: root, entryPoints: [entry],
    platform: 'browser', format: 'iife', bundle: true, write: false, metafile: true,
    target: 'es2022', minify: true, legalComments: 'inline', ...options,
  });
  assert.equal(result.outputFiles.length, 1);
  const { inputs, outputs } = result.metafile;
  assert.deepEqual(Object.values(outputs)[0].imports, []);
  const files = Object.keys(inputs).sort();
  const deps = files.filter((p) => p.includes('node_modules/'));
  const own = files.filter((p) => !deps.includes(p));
  assert.deepEqual(own, expected.slice().sort());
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
