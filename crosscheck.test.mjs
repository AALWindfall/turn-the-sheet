// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseRow } from './slate.mjs';
import {
  reviewRules,
  reviewReferences,
  compileReview,
  openReview,
  acceptReply,
  replayReview,
  makeReply,
} from './crosscheck.mjs';
import { readerHTML, readerPositions } from './reader.mjs';

const text = (f) => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cards = text('field-guide.md')
  .trim()
  .split(/\n+(?=# )/u)
  .slice(6);
const rules = reviewRules(...cards);
const evidence = JSON.parse(text('evidence.json'));
const refs = reviewReferences(evidence);
const input = { back: '4 15 0 124', dots: 6, front: '1 24 0 145' };
const ticket = 'ac331908'.repeat(4);
const pending = openReview(input, rules, refs, ticket);
const q = pending.question;
const respond = (marks, p = pending) => acceptReply(p, makeReply(p.question, marks), rules, refs);
const edit = (a, modify) => {
  const b = structuredClone(a);
  modify(b);
  return b;
};
const view = (marks) => respond(marks).evaluation;

test('first pair and second pair agree on the wrong order, two extra sites block it', () => {
  assert.deepEqual(q.pairs, [
    { left: 1, right: 4, site: 1 },
    { left: 2, right: 3, site: 5 },
  ]);
  assert.deepEqual(q.guards, [
    { cell: 1, site: 4 },
    { cell: 2, site: 4 },
  ]);
  assert.deepEqual(view('011000'), {
    findings: ['scan', 'scan'],
    decision: 'conflict',
    reason: 'guard',
    revisit: [{ cell: 1, site: 4 }],
    comparison: null,
  });
  assert.equal(view('010110').reason, 'opposed');
  assert.equal(view('010110').revisit.length, 4);
  assert.equal(view('000110').reason, 'invalid');
  assert.equal(view('000110').revisit.length, 2);
  assert.equal(view('10?110').decision, 'wait');
  assert.deepEqual(view('1001?0').revisit, [{ cell: 1, site: 4 }]);
  assert.equal(view('00??10').decision, 'conflict');
});
test('the front is optional, a mismatch survives and a full reversal is indistinguishable', () => {
  const noFront = openReview({ back: input.back, dots: 6 }, rules, refs, ticket);
  assert.deepEqual(noFront.question, q);
  assert.equal(respond('100110', noFront).evaluation.comparison, null);
  assert.equal(respond('100110', noFront).evaluation.decision, 'punch');
  const alt = openReview({ ...input, front: '0 0 0 0' }, rules, refs, ticket);
  assert.deepEqual(alt.question, q);
  assert.equal(respond('100110', alt).evaluation.comparison.outcome, 'different');
  assert.equal(view('100110').comparison.outcome, 'match');
  const other = view('011010');
  assert.equal(other.decision, 'scan');
  assert.equal(other.comparison.outcome, 'different');
  const [x] = other.comparison.interpretations;
  assert.deepEqual([x.missing, x.extra], [4, 4]);
});
test('reader page and reply allow-list omit both rows, private markers and wrong extras', () => {
  const shared = readerHTML(q);
  const noisy = edit(q, (x) => {
    x.secret = 'do not copy';
    x.pairs[0].answer = 'do not copy';
    x.guards[0].prediction = 'do not copy';
  });
  assert.equal(readerHTML(noisy), shared);
  for (const s of [
    input.front,
    input.back,
    'do not copy',
    refs.primary.objectId,
    'stateRoot',
    'checkPair',
    'prediction',
    'knolo_search',
  ])
    assert.equal(shared.includes(s), false, s);
  assert.equal(shared.includes("default-src 'none'"), true);
  assert.deepEqual(
    readerPositions(q).map((p) => p.index),
    [0, 4, 5, 2, 3, 1]
  );
  assert.throws(() => readerHTML({ ...q, id: '<script>' }));
  assert.throws(() => readerHTML(edit(q, (x) => (x.guards[0].cell = '2'))));
  assert.throws(() => readerHTML(edit(q, (x) => (x.pairs[0].site = 7))));
});
test('cannot swap sessions, coordinates, extra fields or completed observations', () => {
  const reply = makeReply(q, '100110');
  for (const mutate of [
    (x) => (x.id = 'b'.repeat(32)),
    (x) => (x.dots = 8),
    (x) => (x.width = 9),
    (x) => (x.format += '-new'),
    (x) => x.pairs.reverse(),
    (x) => (x.pairs[0].left = 2),
    (x) => (x.guards[0].site = 5),
    (x) => x.guards.pop(),
    (x) => (x.marks = 100110),
    (x) => (x.marks = '100110x'),
    (x) => (x.marks = '1001'),
    (x) => (x.input = input),
    (x) => (x.decision = 'punch'),
  ])
    assert.throws(() => acceptReply(pending, edit(reply, mutate), rules, refs));
  assert.throws(() => acceptReply(respond('100110'), reply, rules, refs));
  assert.throws(() => openReview({ ...input, order: 'punch' }, rules, refs, ticket));
  assert.throws(() => openReview({ ...input, front: '0 0 0' }, rules, refs, ticket));
  assert.throws(() => openReview(input, rules, refs, 'abc'));
});
test('full replay binds both stages, calibration, evidence and exact disagreement sites', () => {
  const report = respond('011000');
  for (const mutate of [
    (x) => (x.evaluation.decision = 'scan'),
    (x) => (x.evaluation.revisit = []),
    (x) => x.evaluation.findings.pop(),
    (x) => (x.evaluation.reason = 'opposed'),
    (x) => (x.evaluation.comparison = {}),
    (x) => (x.references.cross = x.references.primary),
    (x) => delete x.references.drift,
    (x) => x.rules.pop(),
    (x) => x.question.pairs.reverse(),
    (x) => (x.reply.marks = '100110'),
  ])
    assert.throws(() => replayReview(edit(report, mutate), rules, refs));
  assert.deepEqual(replayReview(structuredClone(pending), rules, refs), pending);
  assert.deepEqual(replayReview(JSON.parse(JSON.stringify(report)), rules, refs), report);
  for (const [a, b] of [
    ['spots', 'cross'],
    ['cross', 'drift'],
    ['drift', 'order'],
  ])
    assert.throws(() => reviewReferences({ ...evidence, [a]: evidence[b] }));
});
test('no silent downgrade for a lone pair, a palindrome, or a one-cell alias', () => {
  for (const [back, reason] of [
    ['1 0', 'limited'],
    ['1 0 1', 'indistinguishable'],
    ['0 1 0 1', 'realign'],
    ['0', 'indistinguishable'],
  ]) {
    const p = openReview({ back, dots: 6 }, rules, refs, ticket);
    assert.equal(p.evaluation.decision, reason);
    assert.equal(p.evaluation.comparison, null);
    assert.throws(() => readerHTML(p.question));
    assert.throws(() => makeReply(p.question, '01'));
  }
});
test('verified parameters affect the plan, malformed rule changes fail closed', () => {
  const rule = (index, a, b) =>
    reviewRules(...cards.map((card, i) => (i === index ? card.replace(a, b) : card)));
  const restricted = rule(2, '"budget":2', '"budget":1');
  assert.equal(openReview(input, restricted, refs, ticket).evaluation.decision, 'realign');
  const nearest = rule(1, 'different-site-first', 'nearest-first');
  const original = compileReview(parseRow(input.back, 6), 6, { ...rules, drift: null });
  const changed = compileReview(parseRow(input.back, 6), 6, { ...nearest, drift: null });
  assert.equal(original.question.pairs[1].site, 5);
  assert.equal(changed.question.pairs[1].site, 1);
  assert.throws(() => rule(2, '"budget":2', '"budget":3'));
  assert.throws(() => rule(2, '[-1,1]', '[-1,2]'));
  assert.throws(() => rule(2, '"unknown"', '"blank"'));
  assert.throws(() => rule(1, '"opposed":"conflict"', '"opposed":"scan"'));
  assert.throws(() => rule(1, '"single":"limited"', '"single":"punch"'));
  assert.throws(() => rule(1, '"none":"indistinguishable"', '"none":"wait"'));
  assert.throws(() => rule(1, 'different-site-first', 'other'));
});
test('all 729 answer strings on the example, 727 withhold the front', () => {
  let decisions = 0;
  for (let i = 0; i < 3 ** 6; i++) {
    const marks = i.toString(3).padStart(6, '0').replaceAll('2', '?');
    const x = view(marks);
    if (x.comparison) {
      decisions++;
      assert.ok(['100110', '011010'].includes(marks));
    } else assert.ok(['conflict', 'wait'].includes(x.decision));
  }
  assert.equal(decisions, 2);
});
test('strict mode asks about the middle control and will not silently downgrade', () => {
  const example = { back: '1 2 4 0 0', front: '0 0 1 5 4', dots: 6 };
  const normal = openReview(example, rules, refs, ticket);
  const stronger = openReview({ ...example, strict: true }, rules, refs, ticket);
  assert.equal(respond('0101', normal).evaluation.decision, 'punch');
  assert.deepEqual(stronger.question.guards, [{ cell: 3, site: 4 }]);
  const stop = respond('01010', stronger);
  assert.equal(stop.evaluation.reason, 'guard');
  assert.deepEqual(stop.evaluation.revisit, [{ cell: 3, site: 4 }]);
  assert.equal(respond('10101', stronger).evaluation.comparison.outcome, 'match');
  assert.equal(respond('01011', stronger).evaluation.comparison.outcome, 'different');
  assert.throws(() =>
    replayReview(
      edit(stop, (x) => (x.input.strict = false)),
      rules,
      refs
    )
  );
  assert.equal(openReview({ ...input, strict: true }, rules, refs, ticket).evaluation.decision, 'realign');
  assert.throws(() => openReview({ ...input, strict: 1 }, rules, refs, ticket));
  assert.throws(() => openReview({ ...input, strict: 'false' }, rules, refs, ticket));
  for (const [before, after] of [
    ['"minimum":2', '"minimum":1'],
    ['"control":true', '"control":false'],
    ['"differentSite":true', '"differentSite":false'],
  ])
    assert.throws(() => reviewRules(cards[0], cards[1], cards[2].replace(before, after)));
});
test('offline app carries the same three rules and all saved references', () => {
  const html = text('Turn-the-Sheet.html');
  const data = JSON.parse(html.match(/<script type="application\/json" id="notes">([\s\S]*?)<\/script>/u)[1]);
  assert.deepEqual(reviewRules(...data.guide.slice(6)), rules);
  assert.deepEqual(reviewReferences(data.evidence), refs);
  for (const name of ['drift', 'crosscheck', 'reader']) {
    const raw = html.split('<script id="' + name + '">')[1].split('</script>')[0];
    assert.equal(
      raw.trim(),
      text(name + '.mjs')
        .replace(/^import [^;]+;\n/gm, '')
        .replace(/^export /gm, '')
        .trim()
    );
  }
});
