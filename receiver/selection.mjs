// SPDX-License-Identifier: Apache-2.0
// Reuse the two-receipt verifier and #4170 draft. No search for matching text.
import { mountKnowledgeImageV5 } from '@knolo/core';
import { inspect, caps } from './inspect.mjs';

export const maxDisplay = 65536;
const utf8 = new TextEncoder();
const strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function check(ok, code = 'range') {
  if (!ok) throw new Error(code);
}

// Textarea offsets count UTF-16 units. CRLF is one visible newline, lone
// CR is also displayed as LF. Preserve original bytes, including any BOM.
export function displayText(source) {
  return source.replace(/\r\n?/g, '\n');
}

export function interval(source, reference, entry, first, last) {
  check(Number.isSafeInteger(entry) && entry > 0);
  check(Number.isSafeInteger(first) && Number.isSafeInteger(last) && first >= 0 && first < last);
  check(typeof source === 'string' && source.length <= maxDisplay && !/[\ud800-\udfff]/u.test(source));
  check(Number.isSafeInteger(reference?.start) && reference.start >= 0 &&
    Number.isSafeInteger(reference.end) && reference.end - reference.start === utf8.encode(source).length);
  // A selection cannot start or stop between the halves of a surrogate pair.
  const boundary = i => !/[\udc00-\udfff]/.test(source.charAt(i));
  let from, i = 0;
  for (let unit = 0; unit < last; unit++) {
    check(i < source.length);
    if (unit === first) from = i;
    if (source[i] === '\r' && source[i + 1] === '\n') i++;
    i++;
  }
  check(boundary(from) && boundary(i));
  const start = reference.start + utf8.encode(source.slice(0, from)).length;
  const end = start + utf8.encode(source.slice(from, i)).length;
  return { entry, start, end };
}

// Called inside the worker. Never reconstruct a clipped passage from the
// rest of the object. No excerpt is returned unless that entry was requested.
function excerpt(image, receipt, entry) {
  const part = receipt.returned[entry - 1];
  check(Number.isSafeInteger(entry) && part);
  check(part.end - part.start <= maxDisplay, 'long');
  const object = mountKnowledgeImageV5(image).objects.find(o => o.id === part.objectId);
  const slice = object.bytes.subarray(part.start, part.end);
  check(slice.length === part.end - part.start);
  try { return strict.decode(slice); } catch { throw new Error('encoding'); }
}

export async function reviewSelection(files, { citation, show, pick, expected } = {}) {
  // Snapshot caller-owned buffers before any asynchronous verification.
  check(Array.isArray(files) && files.length === 3 && files.every((b, i) =>
    b instanceof Uint8Array && b.length > 0 && b.length <= (i ? caps.bundle : caps.image)), 'size');
  check(citation === undefined || (citation instanceof Uint8Array && citation.length &&
    citation.length <= caps.citation), 'citation');
  const snapshot = files.map(b => new Uint8Array(b));
  const proof = citation === undefined ? undefined : new Uint8Array(citation);
  const result = await inspect(snapshot, { citation: proof });
  if (show === undefined && pick === undefined) {
    return { hashes: result.hashes, reference: result.reference, root: result.root,
      citationChecked: result.citationChecked };
  }
  check(Array.isArray(expected) && expected.length === 3 &&
    result.hashes.every((hash, i) => expected[i] === hash), 'changed');
  check((show === undefined) !== (pick === undefined));
  const entry = pick ? pick.entry : show;
  const reviewed = JSON.parse(strict.decode(snapshot[1])).receipt;
  const text = excerpt(snapshot[0], reviewed, entry);
  if (!pick) return { text, entry };
  const selected = interval(text, result.reference[entry - 1], entry, pick.start, pick.end);
  const pair = await inspect(snapshot, { citation: proof, span: selected });
  const [{ relation, queryChanged, rows: [row] }] = pair.comparisons;
  return { selected, row, draft: pair.draft, queryChanged, relation, citationChecked: pair.citationChecked,
    hasPublisher: pair.hasPublisher };
}
