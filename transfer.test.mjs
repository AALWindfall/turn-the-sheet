// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkEnvelope, readExchange, writeExchange } from './transfer.mjs';

const edition = fileURLToPath(new URL('./', import.meta.url));
const template = JSON.parse(readFileSync(join(edition, 'receipt-drift.json'), 'utf8'));
const encode = (note) => Buffer.from(JSON.stringify(note, null, 2) + '\n');
const change = (fn) => {
  const clone = structuredClone(template);
  fn(clone);
  return encode(clone);
};

test('three public receipts only, no mixing with row files, no overwriting', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'sheet-transfer-'));
  try {
    const folder = join(tmp, 'evidence');
    const entries = readExchange(edition, edition, false);
    writeExchange(folder, entries);
    assert.deepEqual(readExchange(folder, edition), entries);
    assert.throws(() => writeExchange(folder, entries), /new writable directory/);
    writeFileSync(join(folder, 'private.json'), '{}');
    assert.throws(() => readExchange(folder, edition), /exactly three/);
    const swapped = join(tmp, 'swapped');
    writeExchange(swapped, { ...entries, cross: entries.drift, drift: entries.cross });
    assert.throws(() => readExchange(swapped, edition), /wrong card/);
  } finally {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
});
test('exchange shape check accepts only the expected varying metadata before CLI verification', () => {
  const ok = change((n) => {
    n.receipt.receiptId = 'qr_' + 'b'.repeat(24);
    n.receipt.createdAt = '2026-12-14T00:00:00.123Z';
    n.receipt.durationMs = 0;
  });
  assert.deepEqual(checkEnvelope(ok, template), JSON.parse(ok));
  for (const alter of [
    (n) => (n.private = 'reader ID'),
    (n) => (n.receipt.query += ' back record'),
    (n) => (n.redacted.caller = false),
    (n) => (n.receipt.createdAt = 'reader ID'),
    (n) => (n.receipt.receiptId = 'private input'),
    (n) => (n.receipt.durationMs = -1),
    (n) => (n.receipt.durationMs = '1'),
    (n) => (n.receipt.returned[0].start = 2),
    (n) => (n.receipt.queryResult.hits[0].objectId = 'wrong'),
    (n) => (n.principal = 'other'),
  ])
    assert.throws(() => checkEnvelope(change(alter), template));
  assert.throws(() => checkEnvelope(Buffer.from('not JSON'), template));
  assert.throws(() => checkEnvelope(Buffer.concat([ok, Buffer.from(' ')]), template));
  const duplicate = ok.toString().replace('{', '{"version":"a private row",');
  assert.throws(() => checkEnvelope(Buffer.from(duplicate), template));
});
