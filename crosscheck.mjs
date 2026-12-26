// SPDX-License-Identifier: Apache-2.0
// Used by the offline page and the live receiver. The verifier supplies three rule cards.
import { RowError, parseRow, describe } from './slate.mjs';
import { compilePair, fixedPair, readRule, spotReference } from './spots.mjs';
import { readDriftRule, planDrift, atSite } from './drift.mjs';
import { sameResult } from './report.mjs';

export const reviewFormat = 'turn-the-sheet/crosscheck/1';
export const questionFormat = 'turn-the-sheet/question/1';
export const replyFormat = 'turn-the-sheet/reply/1';
function stopReview(code) {
  throw new RowError(code, 'crosscheck');
}
function checkKeys(value, required, optional = []) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    required.some((key) => !Object.hasOwn(value, key)) ||
    Object.keys(value).some((key) => !required.includes(key) && !optional.includes(key))
  )
    stopReview('fields');
}
export function readCrossRule(card) {
  const fence = String.fromCharCode(96).repeat(3);
  const pieces = typeof card === 'string' ? card.split('\nRule\n' + fence + 'json\n') : [];
  if (pieces.length !== 2 || !pieces[1].includes('\n' + fence)) stopReview('rule');
  let r;
  try {
    r = JSON.parse(pieces[1].split('\n' + fence)[0]);
  } catch {
    stopReview('rule');
  }
  checkKeys(r, ['id', 'reserve', 'table']);
  if (r.id !== 'independent-crosscheck/1' || !['different-site-first', 'nearest-first'].includes(r.reserve))
    stopReview('rule');
  const t = r.table;
  checkKeys(t, ['scan+scan', 'punch+punch', 'opposed', 'invalid', 'partial', 'single', 'none']);
  // A plan may change which site to reserve, never the meaning of its evidence.
  for (const order of ['scan', 'punch']) if (t[order + '+' + order] !== order) stopReview('rule');
  if (
    t.invalid !== 'conflict' ||
    t.opposed !== 'conflict' ||
    t.partial !== 'wait' ||
    t.single !== 'limited' ||
    t.none !== 'indistinguishable'
  )
    stopReview('rule');
  Object.freeze(t);
  return Object.freeze(r);
}

export function reviewRules(firstCard, secondCard, driftCard) {
  return Object.freeze({
    primary: readRule(firstCard),
    cross: readCrossRule(secondCard),
    drift: driftCard === undefined ? null : readDriftRule(driftCard),
  });
}
export function reviewReferences(evidence) {
  const primary = spotReference(evidence.spots),
    cross = spotReference(evidence.cross);
  if (
    evidence.spots.query !== 'paired observation' ||
    evidence.cross.query !== 'independent crosscheck' ||
    primary.objectId === cross.objectId ||
    primary.bundleSha256 === cross.bundleSha256 ||
    !sameResult(primary.pack, cross.pack)
  )
    stopReview('different evidence');
  const drift = spotReference(evidence.drift);
  if (
    evidence.drift.query !== 'counting drift' ||
    !sameResult(primary.pack, drift.pack) ||
    [primary, cross].some((x) => x.objectId === drift.objectId || x.bundleSha256 === drift.bundleSha256)
  )
    stopReview('different evidence');
  return { primary, cross, drift };
}

// Neither the front nor any answer is an argument to site selection.
// The entire available decision rule is frozen before the reader answers.
export function compileReview(row, dots, rules, strict = false) {
  if (typeof strict !== 'boolean' || (strict && !rules.drift?.strict)) stopReview('rule');
  const first = compilePair(row, dots, rules.primary);
  const checks = first.pair ? [first] : [];
  let guards = Object.freeze([]),
    blocked = false;
  if (first.pair && rules.drift) {
    const extra = planDrift(row, dots, rules, first.pair, strict);
    guards = extra.guards;
    blocked = extra.blocked;
    const p = extra.pair;
    if (p) checks.push(fixedPair(p, atSite(row, p.left, p.site), atSite(row, p.right, p.site), rules.primary));
  } else if (first.pair) {
    const start = first.pair.left; // one-based index is the next zero-based offset
    const avoid = rules.cross.reserve === 'different-site-first' ? first.pair.site : 0;
    let next = compilePair(row, dots, rules.primary, start, avoid);
    if (!next.pair && avoid) next = compilePair(row, dots, rules.primary, start);
    if (next.pair) checks.push(next);
  }
  const pairs = Object.freeze(checks.map((c) => c.pair));
  const question = Object.freeze({ width: row.length, dots, pairs, guards });
  const table = rules.cross.table;
  const initial = blocked ? rules.drift.onAlias : [table.none, table.single, 'ask'][pairs.length];
  function assess(marks) {
    if (typeof marks !== 'string' || marks.length !== pairs.length * 2 + guards.length || /[^01?]/u.test(marks))
      stopReview('marks');
    if (blocked) return { findings: [], reason: 'alias', decision: initial };
    const findings = checks.map((check, i) => check.resolve(marks.slice(2 * i, 2 * i + 2)));
    const reason = !findings.length
      ? 'none'
      : findings.includes('conflict')
        ? 'invalid'
        : findings.includes('wait')
          ? 'partial'
          : findings.length === 1
            ? 'single'
            : findings[0] === findings[1]
              ? findings.join('+')
              : 'opposed';
    const decision = table[reason];
    if (guards.length && ['scan', 'punch'].includes(decision)) {
      const observed = marks.slice(4);
      const mismatched = guards.some(
        ({ cell, site }, i) =>
          observed[i] !== '?' &&
          observed[i] !== atSite(row, decision === 'scan' ? cell : row.length + 1 - cell, site)
      );
      if (mismatched) return { findings, reason: 'guard', decision: table.invalid };
      if (observed.includes('?')) return { findings, reason: 'partial', decision: table.partial };
    }
    return { findings, reason, decision };
  }
  return { question, assess, initial };
}
function reviewPlan(input, rules) {
  checkKeys(input, ['back', 'dots'], ['front', 'strict']);
  if (Object.hasOwn(input, 'strict') && typeof input.strict !== 'boolean') stopReview('strict');
  const row = parseRow(input.back, input.dots, 'back');
  if (Object.hasOwn(input, 'front') && parseRow(input.front, input.dots, 'front').length !== row.length)
    throw new RowError('width', 'back');
  return compileReview(row, input.dots, rules, input.strict);
}
function checkID(id) {
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/u.test(id)) stopReview('id');
}
export function makeReply(question, marks) {
  const { id, width, dots, pairs, guards } = question;
  checkID(id);
  if (
    typeof marks !== 'string' ||
    /[^01?]/u.test(marks) ||
    pairs.length !== 2 ||
    marks.length !== 2 * pairs.length + guards.length
  )
    stopReview('marks');
  return { format: replyFormat, id, width, dots, pairs, guards, marks };
}
export function openReview(input, rules, references, id) {
  checkID(id);
  if (!rules.drift) stopReview('rule');
  const plan = reviewPlan(input, rules);
  const question = { format: questionFormat, id, ...plan.question };
  return {
    format: reviewFormat,
    rules: [rules.primary.id, rules.cross.id, rules.drift.id],
    references,
    input,
    question,
    reply: null,
    evaluation: {
      decision: plan.initial,
      findings: [],
      reason: plan.initial === 'realign' ? 'alias' : ['none', 'single', 'pending'][question.pairs.length],
      comparison: null,
    },
  };
}
export function acceptReply(pending, reply, rules, references) {
  if (!pending?.question || pending.reply !== null) stopReview('not pending');
  const fresh = openReview(pending.input, rules, references, pending.question.id);
  if (!sameResult(pending, fresh)) stopReview('inconsistent');
  if (fresh.evaluation.decision !== 'ask') stopReview('not pending');
  const expected = makeReply(fresh.question, reply?.marks);
  if (!sameResult(reply, expected)) stopReview('wrong question');
  const { back, dots, front } = fresh.input;
  const assessment = reviewPlan(fresh.input, rules).assess(expected.marks);
  const order = assessment.decision;
  const comparison =
    front && (order === 'scan' || order === 'punch') ? describe({ back, dots, front, order }) : null;
  const revisit = recheckPositions(fresh.question, expected.marks, assessment, parseRow(back, dots));
  return { ...fresh, reply: expected, evaluation: { ...assessment, revisit, comparison } };
}
function recheckPositions({ pairs, guards }, marks, { findings, reason }, row) {
  const positions = pairs.flatMap(({ left, right, site }) => [
    { cell: left, site },
    { cell: right, site },
  ]);
  if (reason === 'opposed') return positions;
  if (reason === 'invalid') return positions.filter((_, i) => findings[Math.floor(i / 2)] === 'conflict');
  if (reason === 'partial') return [...positions, ...guards].filter((_, i) => marks[i] === '?');
  if (reason === 'guard')
    return guards.filter(
      ({ cell, site }, i) =>
        marks[4 + i] !== atSite(row, findings[0] === 'scan' ? cell : row.length + 1 - cell, site)
    );
  return [];
}
export function replayReview(file, rules, references) {
  if (file?.format !== reviewFormat) stopReview('version');
  if (!sameResult(file.references, references)) stopReview('different evidence');
  const initial = openReview(file.input, rules, references, file.question?.id);
  const fresh = file.reply === null ? initial : acceptReply(initial, file.reply, rules, references);
  if (!sameResult(file, fresh)) stopReview('inconsistent');
  return fresh;
}
