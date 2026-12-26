// SPDX-License-Identifier: Apache-2.0
// A trusted host supplies one reviewed search, one actual response with its
// export, and (optionally) its own authorized reader. Return only verified text.
import { createHash } from 'node:crypto';
import { isUint8Array } from 'node:util/types';
import { openKnowledgeImageV5, verifyKnoloReceiptBundleV1 } from '@knolo/core';
import { checkCoverage } from './coverage.mjs';

const MiB = 1024 * 1024;
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const sha = (b) => createHash('sha256').update(b).digest('hex');
function requireValue(condition) {
  if (!condition) throw new Error();
}
function natural(x, limit) {
  return Number.isSafeInteger(x) && x >= 0 && x <= limit;
}
function copy(bytes, limit) {
  requireValue(isUint8Array(bytes) && bytes.byteLength > 0 && bytes.byteLength <= limit);
  return new Uint8Array(bytes);
}
function verified(image, input) {
  const raw = copy(input, MiB);
  const note = JSON.parse(decoder.decode(raw));
  const v = verifyKnoloReceiptBundleV1(note, image);
  requireValue(
    v.ok && v.type === 'openclaw-knolo-query-v1' && v.redactedCaller &&
    v.decision === 'allow' && v.integrity === 'record-and-replay'
  );
  return { note, digest: sha(raw) };
}
function checkBytes(object, start, end, text) {
  requireValue(typeof text === 'string' && text.isWellFormed());
  const bytes = Buffer.from(text);
  requireValue(end > start && bytes.length === end - start && object.bytes.subarray(start, end).equals(bytes));
  return bytes;
}

// A search receipt describes the ranges. Check the bytes the client actually
// got, including unused hits. Never manufacture an excerpt from the local V5.
function received(result, receipt, objects) {
  const { imageId, receiptId, stateRoot, match, returned, queryResult } = receipt;
  const same = (r) =>
    r.imageId === imageId && r.receiptId === receiptId && r.stateRoot === stateRoot &&
    r.planRoot === queryResult.planRoot && r.resultRoot === queryResult.resultRoot && r.match === match;
  requireValue(result.version === 1 && Array.isArray(result.receipts) && result.receipts.length === 1);
  requireValue(same(result.receipts[0]) && Array.isArray(result.hits) && result.hits.length === returned.length);
  const parts = new Map();
  let searchBytes = 0;
  for (const [i, { objectId, start, end }] of returned.entries()) {
    const hit = result.hits[i], object = objects.get(objectId);
    requireValue(
      same(hit) && hit.objectId === objectId && hit.kind === object.kind &&
      hit.start === start && hit.end === end && !parts.has(objectId)
    );
    const bytes = checkBytes(object, start, end, hit.excerpt);
    parts.set(objectId, { start, end, bytes });
    searchBytes += bytes.length;
  }
  return { parts, searchBytes };
}

async function assemble({ image, reviewed, current, result, get, span, maxGets = 32, maxBytes = 262144 }) {
  requireValue(natural(maxGets, 256) && natural(maxBytes, MiB) && maxBytes > 0);
  const pack = copy(image, 32 * MiB);
  const a = verified(pack, reviewed), b = verified(pack, current);
  if (span !== undefined) span = { ...span };
  const search = checkCoverage(a.note, b.note, span);
  requireValue(search.status === 'covered' || search.status === 'incomplete');
  const { imageId, stateRoot, returned } = a.note.receipt;
  const required = span === undefined
    ? returned
    : [{ objectId: returned[span.entry - 1].objectId, start: span.start, end: span.end }];
  const deliveredBytes = required.reduce((n, p) => n + p.end - p.start, 0);
  requireValue(deliveredBytes > 0 && deliveredBytes <= maxBytes);
  const objects = new Map(openKnowledgeImageV5(pack).materialize().objects.map(
    (o) => [o.id, { kind: o.kind, bytes: Buffer.from(o.bytes) }]
  ));
  const { parts, searchBytes } = received(result, b.note.receipt, objects);
  const passages = [], ranges = [];
  let gets = 0, fetchedBytes = 0;
  for (const { objectId, start, end } of required) {
    const object = objects.get(objectId);
    requireValue(object.kind === 'chunk' && end <= object.bytes.length);
    const pieces = [];
    let cursor = start;
    // A response may stop early at a UTF-8 boundary. Advance by the returned
    // exclusive end. Only request gaps inside this approved interval.
    async function fill(until) {
      while (cursor < until) {
        requireValue(typeof get === 'function' && gets < maxGets);
        gets++;
        const doc = await get({ imageId, stateRoot, objectId, start: cursor, end: until });
        const next = doc.end;
        requireValue(
          doc.imageId === imageId && doc.stateRoot === stateRoot && doc.objectId === objectId &&
          doc.kind === object.kind && doc.start === cursor && natural(next, until) && next > cursor
        );
        pieces.push(checkBytes(object, cursor, next, doc.content));
        fetchedBytes += next - cursor;
        ranges.push({ entry: span?.entry ?? passages.length + 1, start: cursor, end: next });
        cursor = next;
      }
    }
    const p = parts.get(objectId);
    if (p && p.end > start && p.start < end) {
      await fill(Math.max(start, p.start));
      const right = Math.min(p.end, end);
      pieces.push(p.bytes.subarray(cursor - p.start, right - p.start));
      cursor = right;
    }
    await fill(end);
    const body = Buffer.concat(pieces);
    requireValue(body.length === end - start && body.equals(object.bytes.subarray(start, end)));
    passages.push(decoder.decode(body));
  }
  // No output until every requested interval has passed, including its last byte.
  return {
    passages,
    report: {
      status: gets ? 'recovered' : 'complete',
      search,
      searchBytes,
      reusedBytes: deliveredBytes - fetchedBytes,
      fetchedBytes,
      deliveredBytes,
      gets,
      ranges,
      reviewedSha256: a.digest,
      searchSha256: b.digest,
    },
  };
}

/**
 * image, reviewed, current are raw bytes. result is the full single-mount
 * knolo_search result corresponding to current. get(args) must use that same
 * active session and permissions. Only the returned passages go to the app.
 * The report describes local delivery. Neither export covers later reads.
 */
export async function deliverReviewed(input) {
  try {
    return await assemble(input);
  } catch {
    // Do not copy queries, server diagnostics, partial passages or paths to logs.
    const error = new Error('Could not deliver all reviewed bytes. Hold the decision.');
    error.code = 'ERR_KNOLO_DELIVERY';
    throw error;
  }
}
