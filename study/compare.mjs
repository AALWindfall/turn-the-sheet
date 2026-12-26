// SPDX-License-Identifier: Apache-2.0
// Simulations on external row shapes. Answers come from the physical scan in
// fixtures.py. The planned coordinates come only from the candidate record.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFixtures } from './stream.mjs';
import { compilePair } from '../spots.mjs';
import { compileReview, reviewRules } from '../crosscheck.mjs';
import { parseRow, transform } from '../slate.mjs';

const cards = readFileSync(new URL('../field-guide.md', import.meta.url), 'utf8')
  .replace(/\r\n/g, '\n')
  .trim()
  .split(/\n+(?=# )/u);
const rules = reviewRules(...cards.slice(6, 8));
const [source, ...rows] = (await readFixtures())
  .replace(/^\ufeff/, '')
  .trim()
  .split(/\r?\n/)
  .map((v) => JSON.parse(v));
assert.equal(rows.length, source.distinct);
assert.equal(new Set(rows.map((row) => row.front)).size, rows.length);
assert.equal(
  rows.reduce((sum, row) => sum + row.count, 0),
  source.included
);
const byShape = { palindrome: 0, onePair: 0, twoSameSite: 0, twoDifferentSites: 0 };
const occurrences = { ...byShape };
const methods = ['one', 'pair', 'three', 'cross'];
const cases = {};
const flip = (x) => (x === '1' ? '0' : '1');
const swap = (str, mask) => Array.from(str, (b, i) => (mask & (1 << i) ? flip(b) : b)).join('');
const at = (scan, pos, site) =>
  pos < 1 || pos > scan.length ? '?' : String((scan[pos - 1] >> (site - 1)) & 1);
function answers(scan, pairs, shift = 0) {
  return pairs
    .map(({ left, right, site }) => at(scan, left + shift, site) + at(scan, right + shift, site))
    .join('');
}

function score(group, order, plan, primary, marks) {
  const n = marks.length;
  const first = n ? primary.resolve(marks.slice(0, 2)) : null;
  // The third observation is the left site of the reserved pair. Unanimity only.
  const left = (b) => (b === '?' ? null : primary.resolve(b + flip(b)));
  const single = n ? left(marks[0]) : null;
  // The reserve site's expected polarity may be opposite to the first's.
  const third = n === 4 && marks[2] !== '?' ? plan.assess('??' + marks[2] + flip(marks[2])).findings[1] : null;
  const decisions = [single, first, third && third === first ? first : null, plan.assess(marks).decision];
  const costs = [n ? 1 : 0, n ? 2 : 0, n === 4 ? 3 : 0, n === 4 ? 4 : 0];
  const bucket = (cases[group] ??= {});
  for (const [i, key] of methods.entries()) {
    const total = (bucket[key] ??= { right: 0, wrong: 0, held: 0, questions: 0 });
    const v = decisions[i];
    total.questions += costs[i];
    total[v === order ? 'right' : v === 'punch' || v === 'scan' ? 'wrong' : 'held']++;
  }
}
for (const { front, scan, dots, count } of rows) {
  assert.deepEqual(transform(parseRow(front, dots)), scan);
  for (const order of ['scan', 'punch']) {
    const log = order === 'scan' ? scan : scan.toReversed();
    const plan = compileReview(log, dots, rules);
    const primary = compilePair(log, dots, rules.primary);
    const pairs = plan.question.pairs;
    assert.deepEqual(pairs[0] ?? null, primary.pair);
    const kind = !pairs.length
      ? 'palindrome'
      : pairs.length === 1
        ? 'onePair'
        : pairs[0].site === pairs[1].site
          ? 'twoSameSite'
          : 'twoDifferentSites';
    if (order === 'scan') {
      byShape[kind]++;
      occurrences[kind] += count;
    }
    const marks = answers(scan, pairs);
    const run = (group, m) => score(group, order, plan, primary, m);
    run('cleanAll', marks);
    run('shiftLeftAll', answers(scan, pairs, -1));
    run('shiftRightAll', answers(scan, pairs, 1));
    run('reverseAll', answers(scan.toReversed(), pairs));
    if (pairs.length) run('flipFirstPairWhereAvailable', swap(marks, 3));
    if (pairs.length === 2) {
      run('cleanSupported', marks);
      run('flipFirstPair', swap(marks, 3));
      run('flipReservePair', swap(marks, 12));
      run('sameSiteBias', swap(marks, pairs[0].site === pairs[1].site ? 15 : 3));
      run('reverseSupported', answers(scan.toReversed(), pairs));
      for (let i = 0; i < 4; i++) run('oneUnknown', marks.slice(0, i) + '?' + marks.slice(i + 1));
      for (let mask = 1; mask < 16; mask++) {
        const weight = mask.toString(2).replaceAll('0', '').length;
        run('flip' + weight, swap(marks, mask));
      }
    }
    // A transcription error may change the very coordinates selected.
    // Re-plan with the damaged source, hold the physical strip unchanged.
    for (let i = 0; i < log.length; i++)
      for (let d = 0; d < dots; d++) {
        const changed = log.slice();
        changed[i] ^= 1 << d;
        const next = compileReview(changed, dots, rules);
        const first = compilePair(changed, dots, rules.primary);
        score('sourceOneBit', order, next, first, answers(scan, next.question.pairs));
      }
  }
}
const supported = 2 * (byShape.twoDifferentSites + byShape.twoSameSite);
assert.equal(cases.cleanSupported.cross.right, supported);
assert.equal(cases.cleanSupported.three.right, supported);
assert.equal(cases.flip2.three.wrong, 0);
assert.equal(cases.flip3.three.wrong, supported);
assert.equal(cases.cleanAll.cross.right, supported);
assert.equal(cases.cleanAll.cross.wrong, 0);
assert.equal(cases.flipFirstPair.pair.wrong, supported);
assert.equal(cases.flipFirstPair.cross.held, supported);
for (const [n, ways] of [
  [1, 4],
  [2, 6],
  [3, 4],
])
  assert.equal(cases['flip' + n].cross.held, supported * ways);
assert.equal(cases.flip4.cross.wrong, supported);
assert.equal(cases.oneUnknown.cross.held, supported * 4);
assert.equal(cases.reverseSupported.cross.wrong, supported);
const output = { source, byShape, occurrences, cases };
if (process.argv[2] === '--check') {
  const saved = JSON.parse(readFileSync(new URL('results.json', import.meta.url), 'utf8'));
  assert.deepEqual(output, saved);
  console.log(
    'All ' +
      rows.length +
      ' distinct row shapes, both directions and all ' +
      Object.keys(cases).length +
      ' comparisons reproduced.'
  );
} else console.log(JSON.stringify(output, null, 2));
