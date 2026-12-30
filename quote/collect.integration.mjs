// SPDX-License-Identifier: Apache-2.0
// Optional. This executes code in the trusted checkout supplied on the command line.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const hosts = ['mcp-stdio-client', 'ai-sdk', 'mastra'];
const [checkout, patched, ...rest] = process.argv.slice(2);
assert.ok(checkout && !rest.length && patched !== '',
  'Use node quote/collect.integration.mjs MAIN [WITH_4512]');
const root = resolve(checkout);
const dir = mkdtempSync(resolve(tmpdir(), 'sheet-quote-test-'));
const scratch = join(dir, 'private temp');
const env = { ...process.env, TEMP: scratch, TMP: scratch, TMPDIR: scratch, KNOLO_MCP_CONFIG: 'unused' };
const read = name => readFileSync(join(dir, name));
const expected = { scope: 'one-excerpt', verified: 1, hits: 1, location: 'absent',
  matched: true, issue: null, within: 1, bytes: 55 };

function run(name, args, status = 0) {
  const script = fileURLToPath(new URL(name + '.mjs', import.meta.url));
  const r = spawnSync(process.execPath, [script, ...args], {
    cwd: dir, env, windowsHide: true, encoding: 'utf8', timeout: 100000,
  });
  assert.equal(r.status, status, r.stderr);
  assert.deepEqual(readdirSync(scratch), []);
  if (status === 2) {
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /^Quote collection stopped\./);
    for (const label of [root, dir, 'unused', 'Annual enterprise', 'qr_']) assert.ok(!r.stderr.includes(label));
  } else {
    assert.equal(r.stderr, '');
    assert.deepEqual(JSON.parse(r.stdout), status === 1
      ? { scope: 'one-excerpt', verified: 1, hits: 0, location: 'absent', matched: false, issue: 'empty-receipt' }
      : expected);
  }
}

try {
  mkdirSync(scratch);
  const only = hosts[0];
  for (const args of [[root, '../ai-sdk'], [root, only, '--out'], [root, only, '--extra'], [dir, only],
    [root, only, '--order'], [root, only, '--order', 'other']]) {
    run('collect', args, 2);
  }
  writeFileSync(join(dir, 'package.json'), '{"name":"knolo-monorepo"}');
  run('collect', [dir, only, '--out', 'unused'], 2); // fail after scratch creation
  assert.deepEqual(readdirSync(dir).sort(), ['package.json', 'private temp']);
  const seen = new Set();
  for (const h of hosts) {
    const before = readdirSync(dir).sort();
    run('collect', [relative(dir, root), h]);
    assert.deepEqual(readdirSync(dir).sort(), before);
    for (const order of ['windows-first', 'policy-first']) {
      const out = h + ' ' + order;
      const args = [root, h, '--order', order, '--out', out];
      run('collect', args);
      const files = ['stdout.json', 'support.v5', 'receipt.json'];
      const paths = files.map(f => join(out, f));
      const data = paths.map(read);
      assert.deepEqual(readdirSync(join(dir, out)).sort(), [...files].sort());
      assert.deepEqual(data[1], readFileSync(new URL('./support-policy.v5', import.meta.url)));
      const stdout = JSON.parse(data[0]), { redacted, receipt } = JSON.parse(data[2]);
      assert.equal(stdout.receiptId, receipt.receiptId);
      assert.equal(receipt.imageId, 'support-policy');
      assert.equal(stdout.modelCalled, false);
      assert.equal(stdout.excerpt, 'Annual enterprise refunds are available within 30 days.');
      assert.deepEqual(redacted, { caller: true });
      assert.ok(!Object.hasOwn(receipt, 'caller') && !Object.hasOwn(receipt, 'recordDigest'));
      assert.ok(!seen.has(receipt.receiptId));
      seen.add(receipt.receiptId);
      run('check', paths);
      run('collect', args, 2);
      assert.deepEqual(paths.map(read), data);
    }
    console.log('%s %s | 3/3 matched, two fresh exports replayed, overwrite refused', process.version, h);
  }
  if (patched) {
    for (const order of ['policy-only', 'windows-first', 'policy-first']) {
      const args = ['openai_agents_js', '--order', order];
      const bad = order === 'windows-first';
      run('collect', [root, ...args, ...(bad ? ['--out', 'mismatch'] : [])], bad ? 1 : 0);
      assert.ok(!readdirSync(dir).includes('mismatch'));
      run('collect', [resolve(patched), ...args]);
      console.log('openai_agents_js %s | original %s | #4512 matched', order, bad ? 'empty-receipt' : 'matched');
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
