// SPDX-License-Identifier: Apache-2.0
// JSON is the boundary between a trusted capture and a potentially lossy view.
// Reject duplicate keys (even escaped ones) instead of silently keeping the last.
import { question } from './map.mjs';
const raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const utf8 = new TextEncoder();
const ensure = v => { if (!v) throw new Error('Unsupported document.'); };
export const encode = value => utf8.encode(JSON.stringify(value, null, 2) + '\n');

// Classify a common packing mistake before replay, without echoing caller
// details. The Knolo verifier still checks every candidate that passes here.
export function callerRedacted(note) {
  return note?.redacted?.caller === true && !!note.receipt &&
    !Object.hasOwn(note.receipt, 'caller') && !Object.hasOwn(note.receipt, 'recordDigest');
}

export function parse(data) {
  const text = typeof data === 'string' ? data : raw.decode(data);
  ensure(text.length <= 4 * 1024 * 1024);
  const value = JSON.parse(text);
  // After the grammar check, only object boundaries and property names matter.
  const stack = [];
  const tokens = /"(?:[^"\\]|\\.)*"|[{}[\]]|-?\d[\d.eE+-]*/g;
  let match;
  while ((match = tokens.exec(text))) {
    const token = match[0];
    const first = token[0];
    if (first === '{' || first === '[') {
      ensure(stack.length < 32);
      stack.push(first === '{' ? new Set() : null);
    } else if (first === '}' || first === ']') {
      stack.pop();
    } else if (first === '"') {
      const s = JSON.parse(token);
      ensure(s.isWellFormed());
      if (/^[\t \n\r]*:/.test(text.slice(tokens.lastIndex))) {
        const keys = stack.at(-1);
        ensure(keys && !keys.has(s));
        keys.add(s);
      }
    } else {
      ensure(/^(0|[1-9]\d*)$/.test(token) && Number.isSafeInteger(Number(token)));
    }
  }
  return value;
}

// An adapter can cap a per-image search before it calls the service. The
// original request and the operator's cap must be independent of the hits.
export function perSource(limits) {
  ensure(limits && Object.keys(limits).length === 2);
  const { requested, maxHits } = limits;
  for (const n of [requested, maxHits]) ensure(Number.isSafeInteger(n) && n >= 1 && n <= 1000);
  return Math.min(requested, maxHits);
}

// A digest retained separately binds mappings to a particular search, including
// its global order and each exact export. A digest obtained with a file is not trust.
export function capture(query, response, pairs, sha, limits) {
  const normalized = question(query);
  ensure(normalized && Array.isArray(response.receipts) && response.receipts.length === pairs.length);
  if (limits !== undefined) {
    const expected = perSource(limits);
    ensure(pairs.every(p => parse(p.bundle).receipt.queryResult.plan.limit === expected));
  }
  return {
    ...(limits === undefined ? { version: 1 } : { version: 2, limits: { ...limits } }),
    query: normalized, response: structuredClone(response),
    pins: pairs.map(({ image, bundle }) => ({ image: sha(image), bundle: sha(bundle) })),
  };
}

export function evidenceFiles(reference, pairs) {
  const files = [{ name: 'capture.json', data: encode(reference) }];
  for (const [i, { image, bundle }] of pairs.entries()) {
    files.push({ name: 'pack-' + (i + 1) + '.v5', data: image });
    files.push({ name: 'receipt-' + (i + 1) + '.json', data: bundle });
  }
  return files;
}
