// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { textRow } from './slate.mjs';
import { readRule, askSites, inspectSites, spotReport, spotReference, replaySpots } from './spots.mjs';
import { enumerate } from './pair-grid.mjs';
const text = (file) => readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const card = text('field-guide.md')
  .trim()
  .split(/\n+(?=# )/u)
  .find((s) => s.includes('paired-sites/1'));
const rule = readRule(card);
const evidence = JSON.parse(text('evidence.json'));
const ref = spotReference(evidence.spots);
const input = { back: '4 15 0 124', dots: 6, front: '1 24 0 145' };
const pair = { left: 1, right: 4, site: 1 };
const answer = (marks, request = input) => ({ ...request, observation: { ...pair, marks } });

test('two sites are selected without the target and predict no answers', () => {
  const question = { width: 4, dots: 6, pair };
  assert.deepEqual(askSites({ back: input.back, dots: 6 }, rule), question);
  assert.deepEqual(inspectSites(input, rule), { question, decision: 'ask', comparison: null });
  for (const front of ['145 0 24 1', '0 0 0 0', '1 24 0 145']) {
    const x = inspectSites(answer('01', { ...input, front }), rule);
    assert.deepEqual(x.question, question);
    assert.equal(x.decision, 'scan');
  }
  assert.equal(inspectSites(answer('01', { back: input.back, dots: 6 }), rule).comparison, null);
});
test('one input, opposite observations and a mismatch that survives the order check', () => {
  for (const [marks, order, outcome, front] of [
    ['10', 'punch', 'match', '1 24 0 145'],
    ['01', 'scan', 'different', '145 0 24 1'],
  ]) {
    const x = inspectSites(answer(marks), rule);
    assert.equal(x.decision, order);
    assert.equal(x.comparison.outcome, outcome);
    assert.equal(x.comparison.interpretations[0].reconstructedFront, front);
  }
  for (const marks of ['00', '11', '?1', '0?', '1?', '?0', '??']) {
    const x = inspectSites(answer(marks), rule);
    assert.equal(x.decision, marks.includes('?') ? 'wait' : 'conflict');
    assert.equal(x.comparison, null);
  }
});
test('keep ends, skip a symmetric shell and find the first bottom-row difference', () => {
  const job = { back: '0 78 24 7 0', dots: 8 };
  assert.deepEqual(askSites(job, rule).pair, { left: 2, right: 4, site: 8 });
  for (const back of ['0', '1 24 1', '14 0 0 14', '⠀⠀⠀']) {
    const x = inspectSites({ back, dots: 6 }, rule);
    assert.equal(x.question.pair, null);
    assert.equal(x.decision, 'indistinguishable');
  }
  assert.equal(
    inspectSites({ back: '4 1', dots: 6, observation: { left: 1, right: 2, site: 1, marks: '10' } }, rule)
      .decision,
    'punch'
  );
});
test('changed, unrelated or partial evidence and wrong coordinates cannot decide', () => {
  const report = spotReport(answer('10'), rule, ref);
  assert.deepEqual(replaySpots(JSON.parse(JSON.stringify(report)), rule, ref), report);
  for (const change of [
    (x) => (x.evaluation.decision = 'scan'),
    (x) => (x.rule = 'paired-sites/2'),
    (x) => (x.reference.bundleSha256 = 'old'),
    (x) => (x.reference.pack.stateRoot = 'old'),
    (x) => (x.reference.objectId = evidence.order.objectId),
    (x) => (x.input.observation.marks = '00'),
    (x) => (x.input.front = '0 0 0 0'),
    (x) => (x.evaluation.question.pair.left = 3),
    (x) => (x.input.observation.right = 3),
    (x) => (x.input.observation.marks = '1'),
    (x) => (x.input.observation.marks = '110'),
    (x) => (x.input.observation.marks = 10),
    (x) => (x.input.observation.marks = 'yes'),
    (x) => (x.input.observation.site = 7),
    (x) => (x.input.order = 'scan'),
    (x) => (x.input.front = '1 4'),
    (x) => (x.input.observation.site = null),
    (x) => (x.input.observation.trust = true),
    (x) => (x.input.observation = null),
    (x) => (x.input.back = '1 4 4 1'),
  ]) {
    const wrong = structuredClone(report);
    change(wrong);
    assert.throws(() => replaySpots(wrong, rule, ref));
  }
  for (const card of [null, {}, evidence.blank, { ...evidence.spots, verify: { ok: false } }]) {
    if (card === evidence.blank) assert.throws(() => replaySpots(report, rule, spotReference(card)));
    else assert.throws(() => spotReference(card));
  }
});
test('the selected site comes from the card, invalid action tables fail closed', () => {
  const q = { back: '1 4', dots: 6 };
  const other = readRule(card.replace('[1,4,2,5', '[4,1,2,5'));
  assert.equal(askSites(q, rule).pair.site, 1);
  assert.equal(askSites(q, other).pair.site, 4);
  for (const invalid of [
    '',
    card + card,
    card.replace('[1,4', '[1,1'),
    card.replace('"scan"', '"punch"'),
    card.replace('"wait"', '"maybe"'),
    card.replace('"flat"', '"extra"'),
  ])
    assert.throws(() => readRule(invalid));
});
test('both possible orders across widths 2 through 64 including odd centres', () => {
  for (const dots of [6, 8])
    for (let width = 2; width <= 64; width++) {
      const masks = Array(width).fill(0);
      const i = Math.floor(width / 2) - 1,
        j = width - 1 - i;
      masks[j] = 2 ** (dots - 1);
      if (width % 2) masks[i + 1] = 2 ** dots - 1;
      const row = { back: textRow(masks), dots };
      const { pair } = askSites(row, rule);
      assert.deepEqual(pair, { left: i + 1, right: j + 1, site: dots });
      for (const [marks, order] of [
        ['01', 'scan'],
        ['10', 'punch'],
      ])
        assert.equal(inspectSites({ ...row, observation: { ...pair, marks } }, rule).decision, order);
    }
});
test('exhaustive one-site baseline, two-site check and correlated-error limit', () => {
  const result = enumerate(rule);
  for (const [i, x] of result.entries()) {
    const size = i ? 256 : 64;
    assert.equal(x.records, size ** 2);
    assert.equal(x.indistinguishable, size);
    assert.equal(x.orientations, 2 * (size ** 2 - size));
    assert.equal(x.correct, x.orientations);
    assert.equal(x.oneMisread, x.orientations * 2);
    assert.equal(x.wrongWithOneSite, x.orientations);
    assert.equal(x.conflictsWithTwoSites, x.oneMisread);
    assert.equal(x.bothMisreadWrong, x.orientations);
  }
});
test('the offline page shares the two-site interpreter and the same rule', () => {
  const html = text('Turn-the-Sheet.html');
  const src = html.match(/<script id="spots">([\s\S]*?)<\/script>/u)[1];
  assert.equal(
    src.trim(),
    text('spots.mjs')
      .replace(/^import .+;\n/gm, '')
      .replace(/^export /gm, '')
      .trim()
  );
  const data = JSON.parse(html.match(/<script type="application\/json" id="notes">([\s\S]*?)<\/script>/u)[1]);
  assert.deepEqual(readRule(data.guide.find((s) => s.includes('paired-sites/1'))), rule);
  assert.deepEqual(spotReference(data.evidence.spots), ref);
});
