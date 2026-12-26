// SPDX-License-Identifier: Apache-2.0
// Narrower than the upstream bundle schema. This exchange always asks the
// same three questions about this edition, even when the private row changes.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { RowError } from './slate.mjs';

export const queryKeys = Object.freeze(['spots', 'cross', 'drift']);
const filename = (key) => 'receipt-' + key + '.json';
function reject(reason) {
  throw new RowError(reason, 'query evidence');
}

// Compare bytes, including whitespace. Never reserialize a bundle on output.
// The allow-list excludes paths, extra properties and duplicate JSON fields.
// Timestamps, receipt IDs and elapsed times remain visible to the recipient.
export function checkEnvelope(bytes, template) {
  let r;
  try {
    r = JSON.parse(bytes.toString('utf8')).receipt;
  } catch {
    reject('malformed');
  }
  if (
    !r ||
    typeof r.receiptId !== 'string' ||
    !/^qr_[a-f0-9]{24}$/.test(r.receiptId) ||
    typeof r.createdAt !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(r.createdAt) ||
    !Number.isSafeInteger(r.durationMs) ||
    r.durationMs < 0
  )
    reject('metadata');
  const { receiptId, createdAt, durationMs } = r;
  const allowed = { ...template, receipt: { ...template.receipt, receiptId, createdAt, durationMs } };
  if (!bytes.equals(Buffer.from(JSON.stringify(allowed, null, 2) + '\n')))
    reject('unexpected content or wrong card');
  return allowed;
}
export function readExchange(folder, edition, strict = true) {
  try {
    if (strict) {
      const names = readdirSync(folder).sort();
      if (JSON.stringify(names) !== JSON.stringify(queryKeys.map(filename).sort()))
        reject('expected exactly three receipts');
    }
    const entries = {};
    for (const key of queryKeys) {
      const name = filename(key);
      const path = join(folder, name);
      const s = lstatSync(path);
      if (!s.isFile() || s.size > 32768) reject('expected a small regular file');
      const bytes = readFileSync(path);
      const template = JSON.parse(readFileSync(join(edition, name), 'utf8'));
      const note = checkEnvelope(bytes, template);
      entries[key] = { name, bytes, note };
    }
    if (new Set(Object.values(entries).map((x) => x.note.receipt.receiptId)).size !== 3)
      reject('repeated receipt');
    return entries;
  } catch (error) {
    if (error instanceof RowError) throw error;
    reject('cannot read receipt files');
  }
}
export function writeExchange(folder, entries) {
  try {
    mkdirSync(folder, { mode: 0o700 });
    for (const key of queryKeys)
      writeFileSync(join(folder, filename(key)), entries[key].bytes, { flag: 'wx', mode: 0o600 });
  } catch {
    reject('use a new writable directory');
  }
}
