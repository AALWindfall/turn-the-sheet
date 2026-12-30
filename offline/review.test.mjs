// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

const read = name => readFileSync(join(import.meta.dirname, '..', name));
const json = value => JSON.stringify(value, null, 2) + '\n';

function write(dir, name, data) {
  const path = join(dir, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

// Start outside the script's folder. The child can read only the staged files,
// with no permission to write, spawn helpers or load the project's dependencies.
function isolated(t) {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'private-review-')));
  t.after(() => rmSync(cwd, { recursive: true, force: true, maxRetries: 3 }));
  const folder = join(cwd, '离线 #1');
  write(folder, 'review.mjs', read('review.mjs'));
  function run(code, ...args) {
    const result = spawnSync(process.execPath, [
      '--permission', '--allow-fs-read=' + cwd, join(folder, 'review.mjs'), ...args,
    ], { cwd, encoding: 'utf8', timeout: 30000, windowsHide: true });
    assert.ifError(result.error);
    const { stdout, stderr } = result;
    assert.doesNotMatch(stdout + stderr,
      /private-review-|离线 #|交接 #|qr_|[0-9a-f]{64}|enterprise refunds|which paired observation|private-edit/i);
    assert.equal(result.status, code, stderr);
    if (code === 2) {
      assert.equal(stdout, '');
      assert.ok(stderr.trim());
      return;
    }
    assert.equal(stderr, '');
    return args.length && args[0] !== '--help' ? JSON.parse(stdout) : stdout;
  }
  return { cwd, folder, run };
}

test('the offline replay reports all 51 receipts only after the last recording passes', t => {
  const { folder, run } = isolated(t);
  const help = run(0, '--help');
  for (const flag of ['--quote', '--worksheet', '--top']) assert.ok(help.includes(flag));
  run(2); // Only the script is present.
  const examples = 'order offset test symmetry unicode blank spots cross drift'.split(' ');
  for (const name of [
    'LICENSE', 'files.v5', 'pin.json', 'field-guide.md', 'evidence.json',
    ...examples.map(key => 'receipt-' + key + '.json'),
    'receiver/evidence.json', 'receiver/current.json', 'receiver/retest.json',
    'quote/recording.json', 'quote/support-policy.v5', 'windows.v5', 'trialatlas.v5',
    'receipt-map/recording.json', 'policy.json',
  ]) write(folder, name, read(name));
  run(2); // A prior release has all the other recordings but lacks this one.
  write(folder, 'offline/classroom.json', read('offline/classroom.json'));
  const summary = run(0);
  assert.match(summary, /\b51\b/);
  assert.match(summary, /2\/3.*3\/3/);
  assert.match(summary, /3\/8.*8\/8/);
  const damaged = JSON.parse(read('offline/classroom.json'));
  damaged.at(-1).display.rows.pop();
  write(folder, 'offline/classroom.json', json(damaged));
  run(2);
});

test('a standalone quote check distinguishes another valid receipt, edited text and invalid UTF-8', t => {
  const { cwd, run } = isolated(t);
  const records = JSON.parse(read('quote/recording.json'));
  const original = records['windows-first/pr4512/stdout.json'];
  const receipt = records['windows-first/pr4512/support-policy.receipt.json'];
  const other = records['policy-only/main/support-policy.receipt.json'];
  assert.equal(original.excerpt, records['policy-only/main/stdout.json'].excerpt);
  write(cwd, 'image.v5', read('quote/support-policy.v5'));
  function check(code, bytes, bundle = receipt) {
    write(cwd, 'stdout.json', bytes);
    write(cwd, 'receipt.json', json(bundle));
    return run(code, '--quote', 'stdout.json', 'image.v5', 'receipt.json');
  }
  const stdout = JSON.stringify(original) + '\n';
  assert.equal(check(0, stdout).matched, true);
  assert.equal(check(1, stdout, other).issue, 'different-receipt');
  assert.equal(check(1, stdout.replace('30 days', '14 days')).issue, 'different-text');
  const invalid = Buffer.from(stdout);
  const offset = invalid.indexOf(original.excerpt);
  assert.ok(offset >= 0);
  invalid[offset] = 0xff;
  check(2, invalid);
});

// Recreate the extracted browser files without importing any application code.
function handoff(cwd, { capture, display, receipts }) {
  const input = '交接 #2';
  const dir = join(cwd, input);
  const bytes = json(capture);
  const digest = createHash('sha256').update(bytes).digest('hex');
  write(dir, 'capture.json', bytes);
  write(dir, 'display.json', json(display));
  const images = { slate: 'files.v5', skills: 'windows.v5' };
  for (const [i, bundle] of receipts.entries()) {
    write(dir, 'pack-' + (i + 1) + '.v5', read(images[bundle.receipt.imageId]));
    write(dir, 'receipt-' + (i + 1) + '.json', json(bundle));
  }
  return { input, digest };
}

test('matching two rows is independent of whether the worksheet reader can ask', t => {
  const { cwd, run } = isolated(t);
  const examples = JSON.parse(read('offline/classroom.json'));
  const expected = [['missed', 0], ['ask', 163], ['short', 162]];
  for (const [i, [state, bytes]] of expected.entries()) {
    const { input, digest } = handoff(cwd, examples[i]);
    const args = [input, digest, '--top', '2'];
    const delivery = run(0, ...args);
    assert.equal(delivery.ok, true);
    assert.equal(delivery.verified, 2);
    assert.equal(delivery.matched, 2);
    const result = run(state === 'ask' ? 0 : 1, ...args, '--worksheet');
    assert.deepEqual(result.delivery, delivery);
    assert.equal(result.ok, state === 'ask');
    assert.equal(result.request.state, state);
    assert.equal(result.request.bytes, bytes);
    assert.deepEqual(result.request.pair, result.ok ? { left: 1, right: 4, site: 1 } : undefined);
  }
});

test('a broken handoff cannot produce a worksheet request', t => {
  const { cwd, run } = isolated(t);
  const [, complete, short] = JSON.parse(read('offline/classroom.json'));
  const { input, digest } = handoff(cwd, complete);
  const options = ['--top', '2', '--worksheet'];
  run(2, input, '0'.repeat(64), ...options);
  const { rows } = complete.display;
  const marker = 'private-edit';
  const edited = { ...rows[1], excerpt: marker + rows[1].excerpt.slice(marker.length) };
  for (const [issue, changed] of [
    ['missing', rows.slice(0, 1)],
    ['text', [rows[0], edited]],
  ]) {
    write(cwd, 'other.json', json({ ...complete.display, rows: changed }));
    const result = run(1, input, digest, ...options, '--display', 'other.json');
    assert.equal(result.delivery.rows[1].issue, issue);
    assert.equal(result.request, null);
  }
  write(join(cwd, input), 'receipt-1.json', json(short.receipts[0]));
  run(2, input, digest, ...options);
});
