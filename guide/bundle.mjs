// SPDX-License-Identifier: Apache-2.0
// Only the two upstream receipt verbs run. The input images are bundled
// locally. No npm registry, mounted user data or system paths at runtime.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { build } from '../receiver/node_modules/esbuild-wasm/lib/main.js';

const root = join(import.meta.dirname, '..');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const read = path => readFileSync(join(root, path));

export async function workerFor(rows) {
  assert.equal(rows.length, 61);
  const manifest = rows.map(row => sha(JSON.stringify(row)));
  const paths = ['node:crypto', 'node:path', 'node:os', 'node:fs/promises'];
  const result = await build({
    absWorkingDir: root,
    entryPoints: ['guide/worker.mjs'],
    platform: 'browser', format: 'iife', target: 'es2022', bundle: true,
    minify: true, legalComments: 'inline', write: false, metafile: true,
    alias: Object.fromEntries(paths.map(p => [p, './memory-io.mjs'])),
    define: { 'process.pid': '1', expectedRows: JSON.stringify(manifest) },
  });
  assert.equal(result.outputFiles.length, 1);
  const { inputs, outputs } = result.metafile;
  assert.deepEqual(Object.values(outputs)[0].imports, []);
  const names = Object.keys(inputs).sort();
  const deps = names.filter(p => p.includes('node_modules/'));
  const source = names.filter(p => !deps.includes(p));
  assert.deepEqual(source, ['<define:expectedRows>', 'guide/verify.mjs', 'guide/worker.mjs', 'memory-io.mjs', 'offline/core.mjs']);
  assert.ok(deps.every(p => /^node_modules\/@knolo\/(core\/dist|cli\/bin)\//.test(p)));
  const digest = sha(deps.map(p => p + ' ' + sha(read(p)) + '\n').join(''));
  assert.equal(deps.length, 90);
  assert.equal(digest, 'da4b10d34a51d726b1e90e26583bf24a8e8a3a69039e447c2aced07c2ca140b4');
  assert.equal(sha(JSON.stringify(manifest)), 'c8c92debd6c690df37563afcb8c96e9ef01b6b98b2000129c3c0df2ddd3f0825');
  const resolved = new Set(deps.flatMap(p => inputs[p].imports
    .filter(i => i.path === 'memory-io.mjs').map(i => i.original)));
  assert.deepEqual(resolved, new Set(paths));
  const code = result.outputFiles[0].text;
  assert.ok(!/<\/script[\s>]/i.test(code) && !/\b(eval|Function|import|fetch|WebSocket|importScripts)\s*\(/.test(code));
  return code;
}
