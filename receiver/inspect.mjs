// SPDX-License-Identifier: Apache-2.0
// Runs in a local worker or Node. Only the pinned public sample returns text.
import { mountKnowledgeImageV5, verifyKnoloReceiptBundleV1 } from '@knolo/core';
import { checkCoverage } from '../coverage.mjs';
import { askSites, readRule } from '../spots.mjs';

const MiB = 1024 * 1024;
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
export const caps = { image: 8 * MiB, bundle: MiB, citation: 16 * 1024, entries: 1000 };
export const samplePins = [
  '9bd0f6c0649229f1d5f5b2b4e94ab12b4403ac86dfca3c0ae084fafc3a9e80c8',
  '8eac1422d5f361fe5dd4c3f17267342c8fa64e9cb143212c3bb06d34a27b188d',
  '9bf932f407d3e2cdd2e70c9d5b02ef1e0b09c24f26db27b18a552d2b1a3590af',
  '295c7c1a13e7c68c2f34969b1ed6dfe75e216092efd58e5970712364b9ca54da',
];
export const ruleRange = { entry: 1, start: 1037, end: 1200 };

function requireInput(condition, reason = 'invalid') {
  if (!condition) throw new Error(reason);
}

async function digest(bytes) {
  const value = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(value), (n) => n.toString(16).padStart(2, '0')).join('');
}

function verify(bytes, image) {
  const bundle = JSON.parse(decoder.decode(bytes));
  requireInput(bundle.type === 'openclaw-knolo-query-v1' && bundle.redacted?.caller === true, 'format');
  const checked = verifyKnoloReceiptBundleV1(bundle, image);
  requireInput(checked.ok && checked.redactedCaller && checked.decision === 'allow' &&
    checked.integrity === 'record-and-replay');
  const entries = bundle.receipt.returned;
  requireInput(entries.length <= caps.entries, 'size');
  return bundle;
}

// Compare a range against ONE excerpt. Do not combine two hits or complete
// a short response using the local pack. Positions refer to receipt.returned.
function measure(need, entries, at) {
  const { objectId, start, end } = need;
  let position = null, overlap = 0;
  for (const [i, part] of entries.entries()) {
    if (part.objectId !== objectId) continue;
    const n = Math.max(0, Math.min(end, part.end) - Math.max(start, part.start));
    if (position === null || n > overlap) {
      position = i + 1;
      overlap = n;
    }
  }
  requireInput((at !== null) === (overlap === end - start));
  const status = at !== null ? 'covered' : position === null ? 'absent' : 'short';
  return { start, end, position, status, overlap, missing: end - start - overlap };
}

function compare(before, after, span) {
  const result = checkCoverage(before, after, span);
  if (result.status === 'different-scope') {
    requireInput(before.pack.reference === after.pack.reference, 'publisher');
    throw new Error('scope');
  }
  requireInput(result.status !== 'empty-reference', 'empty');
  const original = before.receipt.returned;
  const wants = span ? [{ ...original[span.entry - 1], start: span.start, end: span.end }] : original;
  const rows = wants.map((w, i) => measure(w, after.receipt.returned, result.at[i]));
  return { covered: result.covered, queryChanged: result.queryChanged, rows };
}

function demo(image, original, candidate) {
  const { objectId } = original.receipt.returned[0];
  const source = mountKnowledgeImageV5(image).objects.find((o) => o.id === objectId);
  for (const { receipt } of [original, candidate]) {
    const hits = receipt.queryResult.hits;
    requireInput(hits.length === 1 && hits[0].objectId === objectId &&
      receipt.returned.length === 1 && receipt.query === original.receipt.query);
  }
  const [span] = candidate.receipt.returned;
  requireInput(span.objectId === objectId && span.start === 0 && span.end >= ruleRange.start);
  // Reconstruct only the part of the JSON rule inside the recorded excerpt.
  const text = decoder.decode(source.bytes.subarray(ruleRange.start, Math.min(ruleRange.end, span.end)));
  let parsed = false;
  try {
    JSON.parse(text);
    parsed = true;
  } catch (e) {
    if (!(e instanceof SyntaxError)) throw e;
  }
  const rule = compare(original, candidate, ruleRange);
  let pair = null;
  if (rule.covered) {
    const fence = String.fromCharCode(96).repeat(3);
    const data = readRule('\nRule\n' + fence + 'json\n' + text + '\n' + fence);
    pair = askSites({ back: '4 15 0 124', dots: 6 }, data).pair;
  }
  return { rule: rule.rows[0], text, parsed, pair, excerptEnd: span.end };
}

// The preflight example accepts ordered prefixes from ordinary chunk searches.
// A draft carries the reference's effective limit. No probe, policy or access grant.
function draft({ receipt }, hash, span) {
  const { queryResult: { plan, hits }, imageId, returned } = receipt;
  if (typeof imageId !== 'string' || !/^[a-zA-Z0-9_.-]{1,128}$/.test(imageId) ||
      plan.kind !== 'chunk' || plan.search !== null || plan.textQuery?.rank !== 'relevance' ||
      plan.filters?.length || plan.joins?.length || plan.orderBy ||
      !Number.isSafeInteger(plan.limit) || plan.limit < 1 || plan.limit > 1000 ||
      returned.length !== hits.length || returned.some((r, i) =>
        r.objectId !== hits[i].objectId || r.start !== 0)) return null;
  const request = { host: 'mcp', mount: imageId, bundleSha256: 'sha256-' + hash, limit: plan.limit };
  if (span) {
    const { entry, start, end } = span;
    request.need = [{ objectId: returned[entry - 1].objectId, start, end }];
  }
  return request;
}

// Optional saved CLI output. Compare with the verified pack and the digest
// of the original file bytes. Re-serializing a bundle changes that digest.
function readCitation(bytes) {
  if (bytes === undefined) return;
  requireInput(bytes instanceof Uint8Array && bytes.length && bytes.length <= caps.citation, 'citation');
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error('citation');
  }
}

function matchCitation(cite, hash, pack) {
  const fields = (value, keys) => value !== null && typeof value === 'object' &&
    !Array.isArray(value) && Object.keys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(value, key));
  requireInput(fields(cite, ['version', 'bundleSha256', 'pack']) &&
    cite.version === 'knolo-verified-answer-v1' && cite.bundleSha256 === 'sha256-' + hash, 'citation');
  const pins = ['byteSha256', 'stateRoot'];
  if (Object.hasOwn(pack, 'reference')) pins.push('reference');
  requireInput(fields(cite.pack, pins) && pins.every(k => cite.pack[k] === pack[k]), 'citation');
}

export async function inspect(files, { sample = false, span, citation } = {}) {
  requireInput(Array.isArray(files) && files.length === (sample ? 4 : 3));
  const inputs = files.map((f, i) => {
    requireInput(f instanceof Uint8Array && f.length && f.length <= (i ? caps.bundle : caps.image), 'size');
    return new Uint8Array(f);
  });
  const selected = span === undefined ? undefined : { ...span };
  const pointer = readCitation(citation);
  const hashes = await Promise.all(inputs.map(digest));
  if (sample) requireInput(hashes.every((h, i) => h === samplePins[i]), 'pin');
  const [image, ...notes] = inputs;
  const [original, ...candidates] = notes.map((b) => verify(b, image));
  if (pointer !== undefined) matchCitation(pointer, hashes[1], original.pack);
  const reference = original.receipt.returned;
  requireInput(reference.length && reference.every((entry) => entry.end > entry.start), 'empty');
  if (selected !== undefined) {
    const { entry, start, end } = selected;
    const target = reference[entry - 1];
    requireInput(Number.isSafeInteger(entry) && target && Number.isSafeInteger(start) &&
      Number.isSafeInteger(end) && start >= target.start && start < end && end <= target.end, 'range');
    const object = mountKnowledgeImageV5(image).objects.find((o) => o.id === target.objectId);
    try { decoder.decode(object.bytes.subarray(start, end)); } catch { throw new Error('range'); }
  }
  const comparisons = candidates.map((c, i) => ({
    relation: hashes[1] === hashes[i + 2] ? 'identical' :
      original.receipt.receiptId === c.receipt.receiptId ? 'sharedId' : 'differentId',
    ...compare(original, c, selected),
    ...(sample ? demo(image, original, c) : {}),
  }));
  // No file names, queries, unverified messages or private excerpts leave the worker.
  return {
    hashes,
    root: original.pack.stateRoot,
    reference: reference.map(({ objectId, start, end }) => ({ objectId, start, end })),
    comparisons,
    citationChecked: pointer !== undefined,
    hasPublisher: original.pack.reference !== undefined,
    draft: draft(original, hashes[1], selected),
    ruleDraft: sample ? draft(original, hashes[1], ruleRange) : null,
  };
}
