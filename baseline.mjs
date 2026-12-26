// SPDX-License-Identifier: Apache-2.0
// Apply only to the result of a verified comparison. This policy does not
// authenticate a report supplied by a third party or judge passage relevance.
const pair = (a) => Array.isArray(a) && a.length === 2;
const positive = (n) => Number.isSafeInteger(n) && n > 0;
const unchangedCount = (a) => pair(a) && positive(a[0]) && a[0] === a[1];
const digest = (v) => typeof v === 'string' && /^sha256-[a-f0-9]{64}$/.test(v);
function sameImage(citations) {
  if (!pair(citations)) return false;
  const [a, b] = citations;
  return (
    a?.version === 'knolo-verified-answer-v1' &&
    a.version === b?.version &&
    digest(a.bundleSha256) &&
    digest(b.bundleSha256) &&
    typeof a.pack?.byteSha256 === 'string' &&
    /^[a-f0-9]{64}$/.test(a.pack.byteSha256) &&
    digest(a.pack.stateRoot) &&
    a.pack.byteSha256 === b.pack?.byteSha256 &&
    a.pack.stateRoot === b.pack.stateRoot &&
    a.pack.reference === b.pack.reference
  );
}

/** Keep changed results out of an automated decision. A plan-only change warns. */
export function checkBaseline(comparison) {
  const hold = (reason = 'invalid') => ({ pass: false, warning: false, reason });
  const { status, changes, firstDifference, sameRead, details: d, citations } = comparison ?? {};
  if (['different-context', 'review-return', 'empty'].includes(status)) return hold(status);
  if (status !== 'same-read' && status !== 'review-plan') return hold();
  if (
    !sameImage(citations) ||
    !Array.isArray(changes) ||
    firstDifference !== null ||
    !unchangedCount(d?.hits) ||
    !unchangedCount(d.returned) ||
    d.firstHitDifference !== null ||
    d.returnChange !== null ||
    !pair(d.limits) ||
    !d.limits.every((n) => n === null || (Number.isSafeInteger(n) && n >= 0)) ||
    !(d.firstTermDifference === null || positive(d.firstTermDifference))
  )
    return hold();
  const warning = status === 'review-plan';
  if (sameRead !== !warning) return hold();
  const plan = changes.includes('plan');
  if (!plan && (d.firstTermDifference !== null || d.limits[0] !== d.limits[1])) return hold();
  if (warning) {
    const valid =
      (changes.length === 1 && (plan || changes[0] === 'match')) ||
      (changes.length === 2 && changes[0] === 'match' && changes[1] === 'plan');
    if (!valid) return hold();
  } else if (changes.length) return hold();
  return { pass: true, warning, reason: status };
}
