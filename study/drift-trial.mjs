// SPDX-License-Identifier: Apache-2.0
// Independent answer generator. Exhaust the values of every queried position
// beyond a strip boundary under the two whole-row offsets. This is stricter
// than expecting the reader to notice a boundary or assuming a missing blank.
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readFixtures } from './stream.mjs';
import assert from 'node:assert/strict';
import { compileReview, reviewRules } from '../crosscheck.mjs';
import { compilePair } from '../spots.mjs';
import { parseRow, transform } from '../slate.mjs';

export function driftTrial(raw, final, check) {
  const base = { ...final, drift: null };
  const [source, ...data] = raw
    .replace(/^\ufeff/, '')
    .trim()
    .split(/\r?\n/)
    .map((s) => JSON.parse(s));
  const words = source.kind === 'words' || source.kind === 'danish';
  assert.ok(data.length <= (words ? 350000 : 6000));
  const byWidth = {};
  assert.ok(
    data.every(
      (r) =>
        [6, 8].includes(r.dots) && typeof r.front === 'string' && Array.isArray(r.scan) && r.scan.length <= 64
    )
  );
  assert.equal(new Set(data.map((r) => r.front)).size, source.distinct);
  assert.equal(data.length, source.distinct);
  assert.equal(
    data.reduce((n, r) => n + r.count, 0),
    source.included
  );
  const coords = (q) => [
    ...q.pairs.flatMap((p) => [p.left, p.right].map((cell) => ({ cell, site: p.site }))),
    ...q.guards,
  ];
  const read = (scan, list, step = 0) =>
    list
      .map(({ cell, site }) => {
        const mask = scan[cell + step - 1];
        return mask === undefined ? '?' : Math.floor(mask / 2 ** (site - 1)) % 2;
      })
      .join('');
  function* expand(s) {
    if (!s.includes('?')) {
      yield s;
      return;
    }
    for (const b of ['0', '1']) yield* expand(s.replace('?', b));
  }
  const counts = {};
  const cost = {};
  const weighted = {};
  const controls = {};
  const strengthened = { cost: {}, clean: {}, mixed: {} };
  function record(key, truth, picked) {
    const bucket = (counts[key] ??= { right: 0, wrong: 0, held: 0 });
    bucket[truth === picked ? 'right' : ['scan', 'punch'].includes(picked) ? 'wrong' : 'held']++;
  }
  function shiftTrials(label, order, scan, q, decide) {
    for (const step of [-1, 1]) {
      const v = read(scan, coords(q), step);
      record(label + 'UnknownEdges', order, decide(v));
      let fools = false;
      const answers = [...expand(v)];
      for (const x of answers) {
        const outcome = decide(x);
        if (['scan', 'punch'].includes(outcome) && outcome !== order) fools = true;
      }
      const stats = (controls[label] ??= { plans: 0, assignments: 0, canMimicOpposite: 0 });
      stats.plans++;
      stats.assignments += answers.length;
      if (fools) stats.canMimicOpposite++;
    }
  }
  const flip = (x) => (x === '0' ? '1' : '0');
  const change = (s, mask) => Array.from(s, (b, i) => (mask & (1 << i) ? flip(b) : b)).join('');
  // Evaluate two policies on exactly the rows where a strict plan exists as
  // well as on the full input. Since the two sets of questions can differ,
  // count both individual flips and the affected row/order/offset cases.
  function mixedTrial(label, order, scan, selected, decide) {
    const b = (strengthened.mixed[label] ??= {
      cases: 0,
      flips: 0,
      wrong: 0,
      wrongCases: 0,
      assignments: 0,
      possibleCases: 0,
    });
    for (const step of [-1, 1]) {
      const v = read(scan, selected, step);
      let wrong = false,
        possible = false;
      b.cases++;
      for (let i = 0; i < v.length; i++) {
        if (v[i] === '?') continue;
        const m = change(v, 1 << i);
        const other = order === 'scan' ? 'punch' : 'scan';
        b.flips++;
        const picked = decide(m);
        if (label === 'standard') record('shiftPlusOneFlip', order, picked);
        if (label === 'strict') record('strictShiftPlusOneFlip', order, picked);
        if (picked === other) {
          b.wrong++;
          wrong = true;
        }
        for (const raw of expand(m)) {
          b.assignments++;
          if (decide(raw) === other) possible = true;
        }
      }
      if (wrong) b.wrongCases++;
      if (possible) b.possibleCases++;
    }
  }
  for (const { scan, front, count, dots } of data) {
    assert.deepEqual(transform(parseRow(front, dots)), scan);
    for (const order of ['scan', 'punch']) {
      const row = order === 'scan' ? scan : scan.toReversed();
      const old = compilePair(row, dots, final.primary);
      const two = compileReview(row, dots, base);
      const c = compileReview(row, dots, final),
        q = c.question;
      const oldQ = { pairs: old.pair ? [old.pair] : [], guards: [] };
      const oldDecide = (m) => old.resolve(old.pair ? m : undefined);
      const twoDecide = (m) => (two.initial === 'ask' ? two.assess(m).decision : two.initial);
      const decide = (m) => (c.initial === 'ask' ? c.assess(m).decision : c.initial);
      record('onePairClean', order, oldDecide(read(scan, coords(oldQ))));
      record('twoPairsClean', order, twoDecide(read(scan, coords(two.question))));
      shiftTrials('onePair', order, scan, oldQ, oldDecide);
      shiftTrials('twoPairs', order, scan, two.question, twoDecide);
      const emitted = c.initial === 'ask' ? q : { pairs: [], guards: [] };
      shiftTrials('final', order, scan, emitted, decide);
      const selected = coords(emitted);
      const key = c.initial === 'ask' ? 'ask' + selected.length : c.initial;
      if (words) {
        const width = scan.length <= 3 ? '1-3' : scan.length <= 8 ? '4-8' : '9-64';
        const group = (byWidth[width] ??= { cases: 0, asked: 0, questions: 0 });
        group.cases++;
        group.questions += selected.length;
        if (c.initial === 'ask') group.asked++;
        const strict = compileReview(row, dots, final, true);
        const asks = strict.initial === 'ask';
        const extra = asks ? coords(strict.question) : [];
        const grade = asks ? 'ask' + extra.length : strict.initial;
        const bucket = strengthened.cost;
        bucket[grade] = (bucket[grade] ?? 0) + 1;
        const band = (strengthened.clean[width] ??= { cases: 0, asked: 0, questions: 0 });
        band.cases++;
        band.questions += extra.length;
        const choose = (ans) => (asks ? strict.assess(ans).decision : strict.initial);
        const correct = read(scan, extra);
        record('strictClean', order, choose(correct));
        if (c.initial === 'ask') mixedTrial('standard', order, scan, selected, decide);
        if (asks) {
          assert.equal(c.initial, 'ask');
          assert.equal(choose(correct), order);
          band.asked++;
          record('strictReversed', order, choose(read(scan.toReversed(), extra)));
          record('strictInvertAll', order, choose([...correct].map(flip).join('')));
          const bias = extra.map((p, i) => (p.site === extra[0].site ? flip(correct[i]) : correct[i])).join('');
          record('strictInvertPrimary', order, choose(bias));
          mixedTrial('standardOnStrictRows', order, scan, selected, decide);
          mixedTrial('strict', order, scan, extra, choose);
        }
      }
      cost[key] = (cost[key] ?? 0) + 1;
      weighted[key] = (weighted[key] ?? 0) + count;
      const actual = read(scan, selected);
      record('finalClean', order, decide(actual));
      if (c.initial !== 'ask') continue;
      assert.deepEqual(q.pairs[0], old.pair);
      assert.equal(decide(actual), order);
      assert.equal(new Set(selected.map((x) => x.cell + '/' + x.site)).size, selected.length);
      record('originalPairBothFlipped', order, oldDecide(change(actual, 3).slice(0, 2)));
      record('firstPairBothFlipped', order, decide(change(actual, 3)));
      record('allFourDirectionalFlipped', order, decide(change(actual, 15)));
      record('allYesNoInverted', order, decide([...actual].map(flip).join('')));
      record('wholeRowReversed', order, decide(read(scan.toReversed(), selected)));
      if (words) {
        const siteError = selected
          .map((p, i) => (p.site === selected[0].site ? flip(actual[i]) : actual[i]))
          .join('');
        record('invertPrimarySiteEverywhere', order, decide(siteError));
      }
      for (let i = 0; i < actual.length; i++)
        record('oneUnknown', order, decide(actual.slice(0, i) + '?' + actual.slice(i + 1)));
      for (let mask = 1; mask < 1 << actual.length; mask++) {
        const k = mask.toString(2).replaceAll('0', '').length;
        if (k <= 3) record('flip' + k, order, decide(change(actual, mask)));
      }
    }
  }
  for (const key of ['finalClean', 'flip1', 'flip2', 'flip3', 'firstPairBothFlipped', 'oneUnknown'])
    assert.equal(counts[key].wrong, 0);
  assert.equal(controls.final.canMimicOpposite, 0);
  assert.equal(counts.finalClean.right, counts.wholeRowReversed.wrong);
  assert.equal(counts.originalPairBothFlipped.wrong, counts.firstPairBothFlipped.held);
  const output = { source, cost, weighted, counts, controls };
  if (words) {
    output.byWidth = byWidth;
    output.strengthened = strengthened;
    assert.equal(counts.strictClean.wrong, 0);
    assert.equal(counts.strictClean.right, counts.strictReversed.wrong);
    assert.equal(counts.strictClean.right, counts.strictInvertAll.held);
    assert.equal(counts.strictClean.right, counts.strictInvertPrimary.held);
    const { strict, standardOnStrictRows } = strengthened.mixed;
    assert.equal(strict.cases, standardOnStrictRows.cases);
    assert.equal(strict.wrong, 0);
    assert.equal(strict.possibleCases, 0);
  }
  if (check) {
    const name =
      source.kind === 'danish'
        ? 'danish.json'
        : words
          ? 'words.json'
          : Object.hasOwn(source, 'overlapDistinct')
            ? 'held.json'
            : 'development.json';
    assert.deepEqual(output, JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8')));
  }
  return output;
}
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const cards = readFileSync(new URL('../field-guide.md', import.meta.url), 'utf8')
    .replace(/\r\n/g, '\n')
    .trim()
    .split(/\n+(?=# )/u)
    .slice(6);
  const check = process.argv[2] === '--check';
  const output = driftTrial(await readFixtures(), reviewRules(...cards), check);
  if (check)
    console.log(
      'Reproduced ' +
        output.source.distinct +
        ' distinct rows and ' +
        output.controls.final.assignments +
        ' shifted assignments.'
    );
  else console.log(JSON.stringify(output, null, 2));
}
