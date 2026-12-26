// SPDX-License-Identifier: Apache-2.0
// Compare the reads represented by two verified query receipts. A stable
// result says nothing about the relevance or truth of either answer.
// Compare JSON values. The order of keys in an object is immaterial.
// Array order matters, including later hits and returned byte ranges.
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

function firstMismatch(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if (!sameResult(a[i], b[i])) return i + 1;
  return null;
}

// Report the first observed difference without printing the terms or objects.
// Only call a change an addition or removal when the shorter list is a prefix.
function returnChange(a, b, position) {
  if (position === null) return null;
  if (position > a.length) return 'added';
  if (position > b.length) return 'removed';
  const x = a[position - 1],
    y = b[position - 1];
  if (x.objectId !== y.objectId) return 'object';
  if (x.start !== y.start || x.end !== y.end) return 'range';
  return 'entry';
}

function readDetails(a, b, firstDifference) {
  const results = [a.queryResult, b.queryResult];
  const terms = results.map((r) => r.plan.textQuery?.terms);
  return {
    limits: results.map(({ plan: { limit } }) => (Number.isSafeInteger(limit) && limit >= 0 ? limit : null)),
    hits: results.map((r) => r.hits.length),
    returned: [a.returned.length, b.returned.length],
    firstTermDifference: terms.every(Array.isArray) ? firstMismatch(...terms) : null,
    firstHitDifference: firstMismatch(results[0].hits, results[1].hits),
    returnChange: returnChange(a.returned, b.returned, firstDifference),
  };
}

// Pure decision table. Call checkPair at the file boundary.
export function compareReads(before, after) {
  const a = before.receipt,
    b = after.receipt;
  const changes = [];
  function check(key, left, right) {
    if (!sameResult(left, right)) changes.push(key);
  }
  check('pack', before.pack, after.pack);
  check('mount', a.imageId, b.imageId);
  check('principal', before.principal, after.principal);
  check('policy', before.policy, after.policy);
  check('query', a.query, b.query);
  const differentContext = changes.length > 0;
  check('match', a.match, b.match);
  check('plan', a.queryResult.plan, b.queryResult.plan);
  check('hits', a.queryResult.hits, b.queryResult.hits);
  check('returned', a.returned, b.returned);
  const firstDifference = firstMismatch(a.returned, b.returned);
  let status = 'same-read';
  if (differentContext) status = 'different-context';
  else if (changes.includes('hits') || firstDifference !== null) status = 'review-return';
  else if (!a.returned.length) status = 'empty';
  else if (changes.length) status = 'review-plan';
  const details = readDetails(a, b, firstDifference);
  return { status, changes, firstDifference, details, sameRead: status === 'same-read' };
}
