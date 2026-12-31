// SPDX-License-Identifier: Apache-2.0
// Compare the browser's inputs and expected result digest with the unbundled
// Knolo CLI, using its native filesystem paths instead of the web adapter.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as core from '@knolo/core';
import { runReceiptCli } from '../node_modules/@knolo/cli/bin/receipt.mjs';
import { catalog } from './catalog.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');
const html = readFileSync(new URL('../Start.html', import.meta.url), 'utf8');
const json = id => JSON.parse(html.split('id="' + id + '" type="application/json">')[1].split('</script>')[0]);
const { rows, images } = catalog();
assert.deepEqual(json('receipt-set'), rows);
const included = json('payload');
assert.deepEqual(Object.keys(included).sort(), Object.keys(images).sort());
for (const [id, bytes] of Object.entries(images)) assert.deepEqual(Buffer.from(included[id], 'base64'), bytes);

const cwd = mkdtempSync(join(tmpdir(), 'sheet-native-'));
try {
  const input = join(cwd, 'receipt.json');
  const pack = join(cwd, 'source.v5');
  const commands = action => runReceiptCli([action, input, '--pack', pack], { cwd, homeDir: cwd, core, print() {} });
  const results = [];
  for (const row of rows) {
    writeFileSync(input, row.raw, { mode: 0o600 });
    writeFileSync(pack, images[row.source], { mode: 0o600 });
    const verify = await commands('verify');
    const cite = await commands('cite');
    assert.ok(verify.ok && verify.redactedCaller && verify.receiptId === row.id);
    assert.equal(verify.byteSha256, sha(images[row.source]));
    assert.equal(cite.bundleSha256, 'sha256-' + sha(row.raw));
    assert.equal(cite.pack.stateRoot, verify.stateRoot);
    results.push({ id: row.id, verify, cite });
  }
  results.sort((a, b) => a.id < b.id ? -1 : 1);
  const normalized = JSON.stringify(results, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
  assert.equal(sha(normalized), '542de72c7055946d40db4b7ec0898c45eb93c810b67db9d74c3e08ed7724b1eb');
  console.log('Unbundled CLI | 61 receipts | verify and cite |', sha(normalized));
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
