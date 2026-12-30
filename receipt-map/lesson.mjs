// SPDX-License-Identifier: Apache-2.0
// A teaching task supplied by the reader, independently of the retrieved text.
// Only pass rows of a display already matched to verified search evidence.
// This module cannot read the V5, a hidden hit, the answer key or the network.
import { inspectSites, readRule } from '../spots.mjs';
import { reading, targetFor, worksheet } from './targets.mjs';

export const practice = Object.freeze({ back: '4 15 0 124', dots: 6 });
export const passage = Object.freeze(targetFor(worksheet, 'slate'));
export const required = passage.end - passage.start;

export function readWorksheet(rows, marks) {
  const { rank, ok, missing } = reading(passage, rows);
  if (!rank) return { state: 'missed', bytes: 0 };
  const hit = rows[rank - 1];
  const bytes = new TextEncoder().encode(hit.excerpt);
  if (hit.start !== 0 || hit.end !== bytes.length) return { state: 'invalid', rank };
  if (!ok) return { state: 'short', rank, bytes: required - missing };

  // Stop at the end of the rule even if the actual receipt covers a longer hit.
  // The example row and probe after the rule must never drive this request.
  let rule;
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, passage.end));
    rule = readRule(text);
  } catch {
    return { state: 'invalid', rank };
  }
  const { question: { pair }, decision } = inspectSites(practice, rule);
  if (decision !== 'ask' || !pair) return { state: 'invalid', rank };
  const result = { state: 'ask', rank, bytes: required, pair };
  if (marks !== undefined) {
    const observation = { ...pair, marks };
    result.simulated = inspectSites({ ...practice, observation }, rule).decision;
  }
  return result;
}
