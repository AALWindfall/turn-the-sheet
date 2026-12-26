// SPDX-License-Identifier: Apache-2.0
// Install both lockfiles, then run node --test upgrade.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const stable = 'receipt-spots.json';
const changed = 'study/tools-0.2.2.json';
function invoke(exit, ...args) {
  const r = spawnSync(process.execPath, ['upgrade.mjs', ...args], {
    cwd: root, encoding: 'utf8', timeout: 60000, windowsHide: true,
  });
  assert.equal(r.status, exit, r.stderr);
  for (const text of ['Which paired', 'observation', 'box:reader', 'qr_', root])
    assert.ok(!(r.stdout + r.stderr).includes(text));
  if (exit === 2) {
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /Upgrade check stopped/);
    return;
  }
  assert.equal(r.stderr, '');
  return JSON.parse(r.stdout);
}

test('an ordinary search remains usable at position one', () => {
  const s = invoke(0, '--first', 'files.v5', stable);
  assert.equal(s.rows[0].outcome, 'kept');
  assert.equal(s.rows[0].after.at[0], 1);
  assert.equal(s.rows[0].probe, undefined);
});

test('the new reader loses a required card, extra reads never turn the search check green', () => {
  const s = invoke(1, '--probe', 'files.v5', stable, changed);
  assert.equal(s.failed, 1);
  assert.equal(s.rows[0].probe, undefined);
  const row = s.rows[1];
  assert.equal(row.input, 2);
  assert.equal(row.outcome, 'lost');
  assert.deepEqual(row.before.at, [1]);
  assert.deepEqual(row.after.at, [null]);
  assert.equal(row.after.reason, 'missing-object');
  assert.equal(row.probe.status, 'recovered');
  assert.equal(row.probe.bytes, 1346);
});

test('a smaller common cap exposes an existing problem on both readers', () => {
  const s = invoke(1, '--cap', '256', 'files.v5', stable);
  assert.equal(s.rows[0].outcome, 'gap-on-both');
  assert.equal(s.rows[0].after.reason, 'short-range');
  assert.equal(s.rows[0].probe, undefined);
});

test('a folder of reviewed exports runs in name order, a stray invalid export cancels the output', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'reviewed-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  writeFileSync(join(dir, 'b.json'), readFileSync(join(root, changed)));
  writeFileSync(join(dir, 'a.json'), readFileSync(join(root, stable)));
  assert.deepEqual(invoke(1, 'files.v5', dir).rows.map((r) => r.outcome), ['kept', 'lost']);
  writeFileSync(join(dir, 'c.json'), '{}');
  invoke(2, 'files.v5', dir);
  invoke(2, '--cap', '0', 'files.v5', stable);
  invoke(2, '--cap', '2.1', 'files.v5', stable);
  invoke(2, '--first', '--first', 'files.v5', stable);
  invoke(2, 'files.v5');
});

test('all seven passages can survive while first-hit consumers change their decision', async () => {
  const { Before, After, withReviewed, search } = await import('./live-readers.mjs');
  const pack = readFileSync(join(root, 'files.v5'));
  await withReviewed(pack, readFileSync(join(root, changed)), async (dir, src) => {
    async function fresh(version, query) {
      const job = mkdtempSync(join(dir, 'wide-'));
      const { current } = await search(job, src, version, 1600, 8, query);
      const path = join(job, 'reviewed.json');
      writeFileSync(path, current, { flag: 'wx' });
      return path;
    }
    const old = await fresh(Before, src.note.receipt.query);
    const proposed = await fresh(After, src.note.receipt.query);
    const empty = await fresh(Before, 'xylophone zzzqqq');
    const [whole] = invoke(0, 'files.v5', old).rows;
    assert.deepEqual(whole.after.at, [2, 3, 4, 1, 5, 6, 7]);
    const batch = invoke(1, '--first', '--probe', 'files.v5', old, proposed, empty);
    assert.deepEqual(batch.rows.map((r) => r.outcome), ['lost', 'gained', 'empty-reference']);
    assert.equal(batch.failed, 2);
    assert.deepEqual(batch.rows[0].probe, { status: 'reordered', gets: 0, bytes: 0 });
    assert.equal(batch.rows[2].probe, undefined);
  });
});
