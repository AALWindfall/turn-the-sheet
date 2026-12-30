// SPDX-License-Identifier: Apache-2.0
// The recording links each stdout to its exports. A receipt alone cannot
// establish which executable printed it, or what a reader saw.
import { verifyKnoloReceiptBundleV1 } from '@knolo/core';
import { sha256Hex } from '../node_modules/@knolo/core/dist/utils/sha256.js';
import { check } from '../window-logic.mjs';
import { encode, parse } from '../receipt-map/files.mjs';
import { checkQuote } from './inspect.mjs';

const utf8 = new TextEncoder();
const compact = data => utf8.encode(JSON.stringify(data) + '\n');
const manifestHash = 'bab8efc02f39bcb70545e6f0acd13f641f3c4fe38f9a9afd8a31e6ccce5a31df';
const policy = 'support-policy';
const orders = {
  'windows-first': ['skills', policy],
  'policy-first': [policy, 'skills'],
  'policy-only': [policy],
};

// Rebuild the original files, including each final LF, from the readable JSON.
// A mismatch invalidates the whole replay, including the download.
export function restore({ recording, support, windows, license }) {
  const docs = parse(recording);
  const files = new Map([['support-policy.v5', support], ['skills.v5', windows], ['LICENSE', license]]);
  for (const [name, data] of Object.entries(docs)) {
    const raw = typeof data === 'string' ? utf8.encode(data) :
      name.endsWith('/stdout.json') ? compact(data) : encode(data);
    check(!files.has(name));
    files.set(name, raw);
  }
  const manifest = docs['evidence.json'];
  check(sha256Hex(files.get('evidence.json')) === manifestHash);
  check(files.size === 42 && Object.keys(manifest.files).length === files.size - 1);
  for (const [name, digest] of Object.entries(manifest.files)) {
    check(files.has(name) && sha256Hex(files.get(name)) === digest);
  }
  return { manifest, files };
}

export function experiment({ manifest, files }) {
  const runs = {};
  const seen = new Set();
  for (const row of manifest.runs) {
    const key = row.case + '/' + row.build;
    check(!Object.hasOwn(runs, key) && ['main', 'pr4512'].includes(row.build));
    check(row.path === key + '/' && row.order.join() === orders[row.case].join());
    const read = name => files.get(row.path + name + '.json');
    const stdout = read('stdout');
    const shown = parse(stdout);
    check(shown.modelCalled === false && shown.quoteCheck.originalMatches === true &&
      shown.quoteCheck.editedMatches === false && shown.quoteCheck.imageVerified === true);
    const edited = shown.quoteCheck.editedQuote;
    check(shown.excerpt === 'Annual enterprise refunds are available within 30 days.' &&
      edited === shown.excerpt.replace('30', '14'));
    const sources = row.order.map(name => {
      const image = files.get(name + '.v5');
      const bundle = read(name + '.receipt');
      const note = parse(bundle);
      const r = note.receipt;
      const proof = verifyKnoloReceiptBundleV1(note, image);
      const recorded = parse(read(name + '.verify'));
      const cite = parse(read(name + '.cite'));
      check(proof.ok && proof.redactedCaller && proof.decision === 'allow' &&
        proof.integrity === 'record-and-replay' && proof.receiptId === r.receiptId);
      check(Object.keys(recorded).length === Object.keys(proof).length &&
        Object.entries(proof).every(([k, v]) => recorded[k] === v));
      check(cite.bundleSha256 === 'sha256-' + sha256Hex(bundle) &&
        cite.pack.stateRoot === proof.stateRoot && cite.pack.byteSha256 === proof.byteSha256);
      check(r.query === 'enterprise refunds' && r.imageId === name &&
        r.returned.length === Number(name === policy) && !seen.has(r.receiptId));
      seen.add(r.receiptId);
      return { name, image, bundle, receiptId: r.receiptId, digest: cite.bundleSha256 };
    });
    // Follow exactly what the host printed, even when another export contains the quote.
    const printed = sources.find(s => s.receiptId === shown.receiptId);
    check(printed);
    const pair = { stdout, image: printed.image, bundle: printed.bundle };
    const original = checkQuote(pair);
    const changed = checkQuote({ ...pair, stdout: compact({ ...shown, excerpt: edited }) });
    check(!changed.matched);
    runs[key] = { stdout, shown, printed, pair, original, changed };
  }
  check(seen.size === 10 && Object.keys(runs).length === 6);
  // Use two fresh receipt IDs from independent runs. The same 55 bytes and
  // even the same query and pack are insufficient to pick the printed ID.
  const fixed = runs['windows-first/pr4512'];
  const other = runs['policy-only/main'];
  const swapped = checkQuote({ ...fixed.pair, bundle: other.pair.bundle });
  check(fixed.original.matched && other.original.matched &&
    fixed.shown.excerpt === other.shown.excerpt && fixed.pair.image === other.pair.image &&
    swapped.issue === 'different-receipt');
  return { runs, swapped, receipts: seen.size };
}
