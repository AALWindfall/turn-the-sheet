// SPDX-License-Identifier: Apache-2.0
import { sameResult } from './receipt-diff.mjs';

// Caller must have verified both bundles on the same trusted image.
// Each required half-open byte interval needs one covering returned entry.
// Match by immutable object ID, never by the ranking or the search terms.
function requirements(entries, span) {
  if (span === undefined) return entries.map((entry, i) => ({ ...entry, entry: i + 1 }));
  const { entry, start, end } = span ?? {};
  const source = Number.isSafeInteger(entry) && entry > 0 && entries[entry - 1];
  if (
    !source ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < source.start ||
    end > source.end ||
    start >= end ||
    Object.keys(span).length !== 3 ||
    !['entry', 'start', 'end'].every((key) => Object.hasOwn(span, key))
  )
    throw new TypeError('Expected a nonempty byte range inside a reviewed entry');
  return [{ entry, objectId: source.objectId, start, end }];
}

export function checkCoverage(reviewed, candidate, span) {
  const a = reviewed.receipt,
    b = candidate.receipt;
  const wants = requirements(a.returned, span);
  const queryChanged = a.query !== b.query;
  const stop = (status) => ({ covered: false, status, queryChanged, at: [], firstGap: null });
  if (
    a.imageId !== b.imageId ||
    ['pack', 'principal', 'policy'].some((k) => !sameResult(reviewed[k], candidate[k]))
  )
    return stop('different-scope');
  if (!wants.length || wants.some((x) => x.start >= x.end)) return stop('empty-reference');

  const byObject = new Map();
  b.returned.forEach(({ objectId, start, end }, index) => {
    if (!byObject.has(objectId)) byObject.set(objectId, []);
    byObject.get(objectId).push({ start, end, position: index + 1 });
  });
  let firstGap = null;
  const at = wants.map(({ entry, objectId, start, end }) => {
    const hits = byObject.get(objectId);
    const found = hits?.find((x) => x.start <= start && x.end >= end);
    if (!found && !firstGap) firstGap = { entry, reason: hits ? 'short-range' : 'missing-object' };
    return found?.position ?? null;
  });
  return { covered: !firstGap, status: firstGap ? 'incomplete' : 'covered', queryChanged, at, firstGap };
}
