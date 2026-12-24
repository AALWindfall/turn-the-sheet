// SPDX-License-Identifier: Apache-2.0
import { RowError, saveCheck } from './slate.mjs';

// Bounded by the computed result's depth. Treat object key order as immaterial
// and keep array order significant. Both operands come from JSON-compatible data.
export function sameResult(actual, expected) {
  if (actual === expected) return true;
  if (
    !actual ||
    !expected ||
    typeof actual !== 'object' ||
    typeof expected !== 'object' ||
    Array.isArray(actual) !== Array.isArray(expected)
  )
    return false;
  const keys = Object.keys(expected);
  return (
    keys.length === Object.keys(actual).length &&
    keys.every((k) => Object.hasOwn(actual, k) && sameResult(actual[k], expected[k]))
  );
}

// Recalculation checks internal consistency. It cannot authenticate the sender
// or detect deliberately replaced inputs accompanied by a new, valid result.
export function readReport(raw) {
  if (raw.length > 524288 || new TextEncoder().encode(raw).length > 524288)
    throw new RowError('too large', 'report');
  let value;
  try {
    value = JSON.parse(raw.replace(/^\ufeff/u, ''));
  } catch {
    throw new RowError('expected JSON', 'report');
  }
  const saved = value && typeof value === 'object' && Object.hasOwn(value, 'format');
  if (saved && value.format !== 'turn-the-sheet/1') throw new RowError('version', 'report');
  const fresh = saveCheck(saved ? value.input : value);
  if (saved && !sameResult(value, fresh)) throw new RowError('inconsistent', 'report');
  return { ...fresh, rechecked: Boolean(saved) };
}

export function cardKeys({ input, comparison }) {
  const keys = new Set(['order']);
  if (input.dots === 8) keys.add('unicode');
  if (
    [comparison.targetFront, ...comparison.interpretations.map((x) => x.reconstructedFront)].some((row) =>
      row.split(' ').includes('0')
    )
  )
    keys.add('blank');
  for (const x of comparison.interpretations) {
    if (x.missing || x.extra) keys.add('offset');
    if (x.compatibleLayouts.length > 1) {
      keys.add('symmetry');
      keys.add('test');
    }
    if (comparison.targetFront === '1 0') keys.add('test');
  }
  return Array.from(keys);
}
