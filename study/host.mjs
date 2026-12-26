// SPDX-License-Identifier: Apache-2.0
// In-process Node adapter. The comparison uses the original receipt bytes,
// including whitespace. It never opens a file, starts a process or logs a query.
import { isUint8Array } from 'node:util/types';
import { citeReceiptBundle } from '@knolo/tools';
import { compareReads } from '../receipt-diff.mjs';
import { checkCoverage } from '../coverage.mjs';
export { checkBaseline } from '../baseline.mjs';

const MiB = 1024 * 1024;
function snapshot(bytes, limit) {
  if (!isUint8Array(bytes) || !bytes.byteLength || bytes.byteLength > limit) throw new TypeError();
  return new Uint8Array(bytes);
}

function readQuery(image, raw) {
  // Keep any BOM in the decoded text so JSON.parse treats it as the CLI does.
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(raw);
  const note = JSON.parse(text);
  if (note?.type !== 'openclaw-knolo-query-v1' || note.redacted?.caller !== true) throw new TypeError();
  // The official helper verifies the image, policy, plan, hits and byte ranges,
  // then binds the citation to the exact same raw bundle.
  const { report, answer } = citeReceiptBundle(note, image, raw);
  if (
    report.ok !== true ||
    report.integrity !== 'record-and-replay' ||
    report.decision !== 'allow' ||
    report.redactedCaller !== true
  )
    throw new TypeError();
  // Keep publisher labels in the comparison, out of the returned citations.
  const {
    version,
    bundleSha256,
    pack: { byteSha256, stateRoot },
  } = answer;
  return { note, cite: { version, bundleSha256, pack: { byteSha256, stateRoot } } };
}

/**
 * Compare two caller-redacted Knolo query exports against the same trusted V5.
 * Accepts Uint8Array or Buffer. On error the caller receives no partial result.
 * @param {Uint8Array} imageBytes up to 32 MiB
 * @param {Uint8Array} beforeBytes up to 1 MiB
 * @param {Uint8Array} afterBytes up to 1 MiB
 */
function verifiedPair(imageBytes, beforeBytes, afterBytes, inspect) {
  try {
    const image = snapshot(imageBytes, 32 * MiB);
    const before = snapshot(beforeBytes, MiB);
    const after = snapshot(afterBytes, MiB);
    const a = readQuery(image, before);
    const b = readQuery(image, after);
    return { ...inspect(a.note, b.note), citations: [a.cite, b.cite] };
  } catch {
    // Neither parser nor verifier diagnostics are safe to send to a host log.
    const error = new Error('Expected one V5 image and two verifiable caller-redacted query bundles.');
    error.code = 'ERR_KNOLO_COMPARISON';
    throw error;
  }
}

export function compareVerified(imageBytes, beforeBytes, afterBytes) {
  return verifiedPair(imageBytes, beforeBytes, afterBytes, compareReads);
}

// Coverage accepts a different query and ranking when the host explicitly
// needs the same bytes. The caller supplies a trusted, reviewed reference.
export function coverageVerified(imageBytes, reviewedBytes, candidateBytes, span) {
  return verifiedPair(imageBytes, reviewedBytes, candidateBytes, (a, b) => checkCoverage(a, b, span));
}
