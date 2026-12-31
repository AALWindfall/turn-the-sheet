// SPDX-License-Identifier: Apache-2.0
// A quote is a smaller claim than a complete host handoff. No caller-supplied
// metadata (including quoteCheck or imageVerified) is proof of a match.
import { mountKnowledgeImageV5, verifyKnoloReceiptBundleV1 } from '@knolo/core';
import { bounded, check, isUtf8, shape } from '../window-logic.mjs';
import { readArchive } from '../receipt-map/archive.mjs';
import { callerRedacted, parse } from '../receipt-map/files.mjs';

const MiB = 1024 * 1024;
const own = (v, k) => Object.hasOwn(v, k);
const position = ['imageId', 'objectId', 'stateRoot', 'start', 'end'];
const keys = [
  'excerpt', 'receiptId', ...position, 'kind', 'planRoot', 'resultRoot', 'match',
  // Non-evidence fields printed by the upstream smoke examples.
  'modelCalled', 'tools', 'quoteCheck', 'verified', 'imageVerified', 'narrow', 'bridge', 'knoloListens',
];

// Host stdout and user-authored MCP configs may have a UTF-8 signature.
// Leave exported receipts, policy files and excerpt bytes untouched.
export function withoutSignature(bytes) {
  return bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
}

export function readQuote(bytes, hint = () => {}) {
  hint('Use a UTF-8 smoke result or a single hit with excerpt and receiptId.', 'stdout');
  check(bytes instanceof Uint8Array && bounded(bytes.length, 4 * MiB));
  if (bytes[0] === 255 || bytes[0] === 254 || bytes.includes(0)) {
    hint('Save host output as UTF-8 JSON. UTF-16 is unsupported.', 'encoding');
    throw Error();
  }
  const quote = parse(withoutSignature(bytes));
  if (Array.isArray(quote) || quote?.hits || quote?.structuredContent || quote?.result?.structuredContent) {
    hint('Supply a single original hit, without the surrounding response or list.', 'multiple');
    throw Error();
  }
  shape(quote, keys);
  check(typeof quote.excerpt === 'string' && quote.excerpt.length > 0 &&
    typeof quote.receiptId === 'string' && /^qr_[a-f0-9]{24}$/.test(quote.receiptId));
  for (const key of ['objectId', 'stateRoot', 'planRoot', 'resultRoot']) {
    if (own(quote, key)) check(typeof quote[key] === 'string' && /^sha256-[a-f0-9]{64}$/.test(quote[key]));
  }
  if (own(quote, 'kind')) check(quote.kind === 'chunk');
  if (own(quote, 'match')) check(['all', 'any', 'partial', 'none'].includes(quote.match));
  if (own(quote, 'imageId')) check(typeof quote.imageId === 'string' && /^[a-zA-Z0-9_.-]+$/.test(quote.imageId));
  if (own(quote, 'start') || own(quote, 'end')) {
    check(Number.isSafeInteger(quote.start) && quote.start >= 0 &&
      Number.isSafeInteger(quote.end) && quote.end > quote.start);
  }
  return quote;
}

function returnedSpans(image, bundle, hint) {
  check(image instanceof Uint8Array && bounded(image.length, 16 * MiB));
  check(bundle instanceof Uint8Array && bounded(bundle.length, 4 * MiB));
  const note = parse(bundle);
  check(note?.type === 'openclaw-knolo-query-v1' && typeof note.receipt?.receiptId === 'string');
  // Do not include the supplied ID, caller or any other file content in a hint.
  if (!callerRedacted(note)) {
    hint('Caller redaction is missing. Ask the sender to run knolo receipt export PRINTED_ID --config knolo-mcp.json --redact --out receipt.json. The query, principal and policy may remain visible.', 'redact');
    throw Error();
  }
  const proof = verifyKnoloReceiptBundleV1(note, image);
  const { receipt: r } = note;
  check(proof.ok && proof.decision === 'allow' && proof.redactedCaller &&
    proof.integrity === 'record-and-replay' && proof.receiptId === r.receiptId);
  const { returned, hitCount, authorization, queryResult } = r;
  check(typeof r.imageId === 'string' && /^[a-zA-Z0-9_.-]+$/.test(r.imageId) &&
    Array.isArray(returned) && returned.length <= 1000 && hitCount === returned.length &&
    queryResult.plan.kind === 'chunk' && queryResult.hits.length === hitCount &&
    authorization.allowedHits.length === hitCount &&
    new Set(returned.map(h => h.objectId)).size === hitCount);
  const { plan, planRoot, resultRoot } = queryResult;
  const match = hitCount && plan.textQuery?.terms.length ? plan.textQuery.mode : 'none';
  check(r.match === match && r.stateRoot === proof.stateRoot && r.stateRoot === queryResult.stateRoot);
  const objects = new Map(mountKnowledgeImageV5(image).objects.map(o => [o.id, o]));
  const spans = returned.map(({ objectId, start, end }, i) => {
    const object = objects.get(objectId);
    check(queryResult.hits[i].objectId === objectId && authorization.allowedHits[i].objectId === objectId &&
      object?.kind === 'chunk' && start === 0 && bounded(end, object.bytes.length));
    const bytes = object.bytes.subarray(start, end);
    check(isUtf8(bytes));
    return { objectId, start, end, bytes, within: i + 1 };
  });
  return { imageId: r.imageId, receiptId: r.receiptId, stateRoot: proof.stateRoot, planRoot, resultRoot, match, spans };
}

// Validate one independently supplied, caller-redacted export against its V5.
// Neither a receipt ID nor an exported record establishes handoff provenance.
export function checkQuote({ stdout, image, bundle }, hint = () => {}) {
  const q = readQuote(stdout, hint);
  hint('Use the matching V5 image and a caller-redacted Knolo query export.', 'receipt');
  const { imageId, receiptId, stateRoot, planRoot, resultRoot, match, spans } = returnedSpans(image, bundle, hint);
  const n = position.filter(k => own(q, k)).length;
  const location = !n ? 'absent' : n === position.length ? 'complete' : 'partial';
  const result = { scope: 'one-excerpt', verified: 1, hits: spans.length, location };
  const fail = issue => ({ ...result, matched: false, issue });
  if (q.receiptId !== receiptId) return fail('different-receipt');
  if (own(q, 'imageId') && q.imageId !== imageId) return fail('different-source');
  if (own(q, 'stateRoot') && q.stateRoot !== stateRoot) return fail('different-state');
  if (own(q, 'planRoot') && q.planRoot !== planRoot) return fail('different-plan');
  if (own(q, 'resultRoot') && q.resultRoot !== resultRoot) return fail('different-result');
  if (own(q, 'match') && q.match !== match) return fail('different-mode');
  if (!spans.length) return fail('empty-receipt');
  const named = own(q, 'objectId') ? spans.filter(s => s.objectId === q.objectId) : spans;
  if (!named.length) return fail('different-object');
  const ranged = own(q, 'start') ? named.filter(s => s.start === q.start && s.end === q.end) : named;
  if (!ranged.length) return fail('different-range');
  const delivered = new TextEncoder().encode(q.excerpt);
  const matches = ranged.filter(s => s.bytes.length === delivered.length &&
    s.bytes.every((v, i) => v === delivered[i]));
  if (!matches.length) {
    const issue = fail('different-text');
    if (ranged.length !== 1) return issue;
    const { bytes } = ranged[0];
    let offset = 0;
    while (offset < bytes.length && bytes[offset] === delivered[offset]) offset++;
    return { ...issue, difference: { offset, returnedBytes: bytes.length, printedBytes: delivered.length } };
  }
  if (matches.length > 1) return fail('ambiguous');
  return { ...result, matched: true, issue: null, within: matches[0].within, bytes: delivered.length };
}

// Check only the three evidence files. A valid ZIP says nothing about the
// selected search, host display or completeness of a multi-source handoff.
async function unpackQuote(bytes) {
  const files = await readArchive(bytes, 'hit');
  const names = ['stdout.json', 'image.v5', 'receipt.json', 'LICENSE', 'NOTICE', 'README.txt'];
  check(files.size === names.length && names.every(name => files.has(name)));
  return {
    stdout: files.get('stdout.json'), image: files.get('image.v5'), bundle: files.get('receipt.json'),
  };
}

// The saved ZIP must come from an independent review. Compare original bytes
// before any JSON conversion, including whitespace and line endings. The
// archive order, file name, instructions and notices are outside this check.
const identical = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);

export async function checkQuoteArchive(bytes, hint = () => {}, saved) {
  hint('Use an original single-hit or printed-pair ZIP. For separate files, supply the output, V5 and receipt.', 'archive');
  const current = await unpackQuote(bytes);
  const result = checkQuote(current, hint);
  if (saved === undefined) return result;
  hint('Check the previously reviewed ZIP. Use the original export with caller redaction.', 'reviewed');
  const prior = await unpackQuote(saved);
  return compareFiles(result, current, prior);
}

function compareFiles(result, current, prior) {
  const reviewed = {
    pairMatched: checkQuote(prior).matched,
    sameOutput: identical(current.stdout, prior.stdout),
    sameImage: identical(current.image, prior.image),
    sameReceipt: identical(current.bundle, prior.bundle),
  };
  return { ...result, reviewed, ok: result.matched && Object.values(reviewed).every(Boolean) };
}

export function compareQuoteFiles(current, prior) {
  return compareFiles(checkQuote(current), current, prior);
}
