// SPDX-License-Identifier: Apache-2.0
// Deliberately slow reference for short rows. Enumerate all possible extra
// questions, compare physical predictions directly. No planner bit masks.
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { compileReview, reviewRules } from './crosscheck.mjs';

const cards = readFileSync(new URL('./field-guide.md', import.meta.url), 'utf8')
  .replace(/\r\n/g, '\n')
  .trim()
  .split(/\n+(?=# )/u);
const rules = reviewRules(...cards.slice(6));
function bit(value, d) {
  return Math.floor(value / 2 ** (d - 1)) % 2;
}
function brute(row, dots, strict = false) {
  const width = row.length,
    priority = [1, 4, 2, 5, 3, 6, 7, 8].slice(0, dots);
  const sites = row.flatMap((_, i) => priority.map((d) => [i, d]));
  const mirror = row.toReversed();
  const readings = [row, mirror];
  const unequal = sites.filter(([i, d]) => i < width - 1 - i && bit(row[i], d) !== bit(mirror[i], d));
  if (!unequal.length) return { state: 'indistinguishable' };
  const [a] = unequal;
  const rest = unequal.filter(([i]) => i > a[0]);
  if (!rest.length) return { state: 'limited' };
  rest.sort((x, y) => Number(x[1] === a[1]) - Number(y[1] === a[1]));
  const spans = [...new Array(2)].flatMap((_, ix) =>
    [-1, 1].map((step) => {
      const actual = readings[ix],
        opposite = readings[1 - ix];
      return ([i, d]) => actual[i + step] !== undefined && bit(actual[i + step], d) !== bit(opposite[i], d);
    })
  );
  const twin = ([i, d]) => [width - 1 - i, d];
  const pair = ([i, site]) => ({ left: i + 1, right: width - i, site });
  let best = null;
  for (const b of rest) {
    const pairSites = [a, twin(a), b, twin(b)];
    if (strict) {
      if (b[1] === a[1]) continue;
      const extras = sites.filter(([i, d]) => !pairSites.some(([j, e]) => i === j && d === e));
      const controls = extras.filter(([i, d]) => bit(row[i], d) === bit(mirror[i], d));
      const enough = (more) => spans.every((excludes) => [...pairSites, ...more].filter(excludes).length >= 2);
      if (controls.some((p) => enough([p]))) return { state: 'ask', cost: 1, pairs: [pair(a), pair(b)] };
      if (!best && controls.some((p) => extras.some((q) => q !== p && enough([p, q]))))
        best = { state: 'ask', cost: 2, pairs: [pair(a), pair(b)] };
      continue;
    }
    const possible = spans.filter((disproves) => !pairSites.some(disproves));
    let min = 3;
    if (!possible.length) min = 0;
    else if (sites.some((p) => possible.every((excludes) => excludes(p)))) min = 1;
    else if (
      sites.some((p, i) =>
        sites.slice(i + 1).some((q) => possible.every((excludes) => excludes(p) || excludes(q)))
      )
    )
      min = 2;
    if (min < 3 && (!best || min < best.cost)) best = { state: 'ask', cost: min, pairs: [pair(a), pair(b)] };
    if (min === 0) break;
  }
  return best ?? { state: 'realign' };
}
function challenge(row, dots, plan, strict = false) {
  const { pairs, guards } = plan.question;
  const coords = pairs
    .flatMap(({ left, right, site }) => [
      { cell: left, site },
      { cell: right, site },
    ])
    .concat(guards);
  assert.equal(new Set(coords.map(({ cell, site }) => cell + '/' + site)).size, coords.length);
  if (strict) {
    assert.notEqual(pairs[0].site, pairs[1].site);
    assert.ok(guards.some(({ cell, site }) => bit(row[cell - 1], site) === bit(row[row.length - cell], site)));
  }
  for (const [order, paper] of [
    ['scan', row],
    ['punch', row.toReversed()],
  ]) {
    const read = (step) =>
      coords
        .map(({ cell, site }) =>
          paper[cell - 1 + step] === undefined ? '?' : bit(paper[cell - 1 + step], site)
        )
        .join('');
    assert.equal(plan.assess(read(0)).decision, order);
    if (strict)
      for (const site of [0, ...new Set(coords.map((x) => x.site))]) {
        const inverted = [...read(0)]
          .map((x, i) => (!site || site === coords[i].site ? String(1 - Number(x)) : x))
          .join('');
        assert.equal(plan.assess(inverted).decision, 'conflict');
      }
    for (const step of [-1, 1]) {
      const shifted = read(step);
      const other = order === 'scan' ? 'punch' : 'scan';
      const fill = (s) => {
        if (!s.includes('?')) {
          assert.notEqual(plan.assess(s).decision, other);
          if (strict)
            for (let i = 0; i < s.length; i++) {
              const flipped = s.slice(0, i) + (s[i] === '1' ? '0' : '1') + s.slice(i + 1);
              assert.notEqual(plan.assess(flipped).decision, other);
            }
          return;
        }
        fill(s.replace('?', '0'));
        fill(s.replace('?', '1'));
      };
      fill(shifted);
    }
  }
}
for (const [dots, alphabet] of [
  [6, [0, 1, 8, 18]],
  [8, [0, 64, 128, 192]],
]) {
  test(
    'strict ' + dots + '-dot plans agree with exhaustive controls, additional sites and mixed errors',
    () => {
      const coverage = new Set();
      for (let n = 4; n <= 6; n++)
        for (let j = 0; j < alphabet.length ** n; j++) {
          const row = Array.from({ length: n }, (_, i) => alphabet[Math.floor(j / 4 ** i) % 4]);
          const expected = brute(row, dots, true),
            plan = compileReview(row, dots, rules, true);
          assert.equal(plan.initial, expected.state);
          coverage.add(expected.state + (expected.cost ?? ''));
          if (plan.initial === 'ask') {
            assert.deepEqual(plan.question.pairs, expected.pairs);
            assert.equal(plan.question.guards.length, expected.cost);
            challenge(row, dots, plan, true);
          }
        }
      for (const k of ['limited', 'indistinguishable', 'realign', 'ask1', 'ask2'])
        assert.ok(coverage.has(k), k);
    }
  );
  test(
    'small ' +
      dots +
      '-dot alphabets: exhaustive minimum extras, reserve tie-breaks and arbitrary edge answers',
    () => {
      const totals = {};
      for (let n = 4; n <= 6; n++)
        for (let j = 0; j < alphabet.length ** n; j++) {
          const row = Array.from({ length: n }, (_, i) => alphabet[Math.floor(j / 4 ** i) % 4]);
          const expected = brute(row, dots),
            plan = compileReview(row, dots, rules);
          assert.equal(plan.initial, expected.state);
          const label = expected.state + (expected.cost ?? '');
          totals[label] = (totals[label] ?? 0) + 1;
          if (expected.state === 'ask') {
            assert.deepEqual(plan.question.pairs, expected.pairs);
            assert.equal(plan.question.guards.length, expected.cost);
            challenge(row, dots, plan);
          }
        }
      assert.equal(
        Object.values(totals).reduce((x, y) => x + y),
        5376
      );
      for (const label of ['limited', 'indistinguishable', 'realign', 'ask0', 'ask1', 'ask2'])
        assert.ok(totals[label] > 0, label);
    }
  );
}
test('wide rows including central cells and bottom sites', () => {
  let state = 49157;
  function sample() {
    state = (state * 16807) % 2147483647;
    return state;
  }
  for (const dots of [6, 8])
    for (let width = 4; width <= 64; width++)
      for (let i = 0; i < 12; i++) {
        const row = Array.from({ length: width }, () => sample() % 2 ** dots);
        const plan = compileReview(row, dots, rules);
        if (plan.initial === 'ask') challenge(row, dots, plan);
      }
});
