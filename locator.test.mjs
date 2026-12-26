// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planPageSites } from './locator.mjs';

const row = (id, ...masks) => ({
  page: 1,
  row: id,
  value: masks.map((m) => String.fromCodePoint(0x2800 + m)).join(''),
});
// Independent physical model. Reverse the entire line of columns at each height.
function reflect(value) {
  const back = Array.from(value, () => []);
  for (const pair of [
    [1, 4],
    [2, 5],
    [3, 6],
    [7, 8],
  ]) {
    const line = [...value].flatMap((c) =>
      pair.map((d) => Math.floor((c.codePointAt(0) - 0x2800) / 2 ** (d - 1)) % 2)
    );
    line.reverse().forEach((v, i) => {
      back[Math.floor(i / 2)][pair[i % 2]] = v;
    });
  }
  return back;
}
const marks = (paper, sites) => sites.map((p) => paper[p.cell - 1][p.site]).join('');
const invert = (s, i) => s.slice(0, i) + (s[i] === '1' ? '0' : '1') + s.slice(i + 1);

// A synthetic four-bit identifier repeated in cells 1 and 3 on the back.
const chart = Array.from({ length: 16 }, (_, i) => {
  const mask = (i % 8) * 8 + (i >= 8 ? 64 : 0);
  return row(i + (i >= 8 ? 5 : 4), 3, mask, 0, mask);
});
test('four bits identify sixteen patterns, doubling the distance rejects every single flip', () => {
  const basic = planPageSites(chart, 4, { budget: 4 });
  const stronger = planPageSites(chart, 4, { budget: 8, distance: 2 });
  const four = (cell) => [1, 2, 3, 8].map((site) => ({ cell, site }));
  assert.deepEqual(basic.question.positions, four(1));
  assert.deepEqual(stronger.question.positions, [...four(1), ...four(3)]);
  for (const r of chart) {
    for (const plan of [basic, stronger]) {
      const answer = marks(reflect(r.value), plan.question.positions);
      assert.deepEqual(plan.match(answer), { status: 'candidate', rows: [r.row] });
      for (let i = 0; i < answer.length; i++) {
        const wrong = plan.match(invert(answer, i));
        if (plan === stronger) assert.deepEqual(wrong, { status: 'none', rows: [] });
        else {
          assert.equal(wrong.status, 'candidate');
          assert.notEqual(wrong.rows[0], r.row);
        }
      }
    }
  }
  assert.deepEqual(planPageSites(chart, 4, { budget: 3 }).match('000'), { status: 'budget', rows: [4, 13] });
  assert.deepEqual(planPageSites(chart, 4, { budget: 6, distance: 2 }).match('000000'), {
    status: 'distance',
    rows: [4],
  });
  assert.deepEqual(stronger.match('0000000?'), { status: 'unknown', rows: [4] });
  assert.deepEqual(stronger.match('0000100?'), { status: 'none', rows: [] });
});
test('every partial answer preserves exactly the compatible row numbers', () => {
  for (const distance of [1, 2]) {
    const plan = planPageSites(chart, 4, { budget: 8, distance });
    const n = plan.question.positions.length;
    const codes = chart.map((r) => marks(reflect(r.value), plan.question.positions));
    for (let i = 0; i < 3 ** n; i++) {
      const answer = i.toString(3).padStart(n, '0').replaceAll('2', '?');
      const rows = chart
        .filter((_, j) => [...answer].every((a, k) => a === '?' || a === codes[j][k]))
        .map((r) => r.row);
      const status = !rows.length ? 'none' : answer.includes('?') ? 'unknown' : 'candidate';
      assert.deepEqual(plan.match(answer), { status, rows });
    }
  }
});
test('no evidence from width alone, identical rows, or a channel with insufficient distance', () => {
  const a = row(8, 0),
    b = row(4, 0),
    c = row(20, 8);
  assert.deepEqual(planPageSites([a], 2).match(''), { status: 'none', rows: [] });
  assert.deepEqual(planPageSites([a], 1).match(''), { status: 'single', rows: [8] });
  assert.deepEqual(planPageSites([a, b], 1).match(''), { status: 'duplicate', rows: [4, 8] });
  const mixed = planPageSites([a, b, c], 1);
  assert.deepEqual(mixed.match('0'), { status: 'duplicate', rows: [4, 8] });
  assert.deepEqual(mixed.match('1'), { status: 'candidate', rows: [20] });
  assert.deepEqual(mixed.match('?'), { status: 'unknown', rows: [4, 8, 20] });
  assert.deepEqual(planPageSites([a, b, c], 1, { budget: 0 }).match(''), {
    status: 'budget',
    rows: [4, 8, 20],
  });
  assert.deepEqual(planPageSites([a, c], 1, { distance: 2 }).match('1'), { status: 'distance', rows: [20] });
});
test('irrelevant fields, ordering, other widths and subsequent edits cannot change the question', () => {
  const page = chart.map((r) => ({ ...r, target: true, back: 'private', filename: 'private.pef' })).reverse();
  page.push(row(99, 255));
  const a = planPageSites(page, 4),
    b = planPageSites(chart, 4);
  assert.deepEqual(a.question, b.question);
  assert.deepEqual(Object.keys(a.question).sort(), ['dots', 'positions', 'width']);
  assert.deepEqual(Object.keys(a.question.positions[0]).sort(), ['cell', 'site']);
  page.forEach((r) => {
    r.value = '';
    r.row = 0;
  });
  assert.deepEqual(a.match('0000'), { status: 'candidate', rows: [4] });
  assert.throws(() => a.question.positions.pop());
  assert.throws(() => {
    a.question.positions[0].site = 2;
  });
  assert.equal(planPageSites([row(1, 0), row(2, 8), row(3, 128, 128)], 1).question.dots, 6);
});
test('reject mixed pages, repeated row numbers, invalid patterns, limits and incomplete packets', () => {
  const a = row(1, 0),
    b = row(2, 255);
  for (const bad of [
    a,
    { ...b, page: 2 },
    { ...b, row: 0 },
    { ...b, value: ' ' },
    { ...b, value: '⠁'.repeat(65) },
  ])
    assert.throws(() => planPageSites([a, bad], 1));
  for (const width of [0, 65, 1.5]) assert.throws(() => planPageSites([a], width));
  for (const budget of [null, -1, 9, 1.5, '4']) assert.throws(() => planPageSites([a], 1, { budget }));
  assert.throws(() => planPageSites([a, b], 1, { distance: 3 }));
  const plan = planPageSites([a, b], 1);
  for (const bad of ['', '01', 'x', 1]) assert.throws(() => plan.match(bad));
});

// Explicitly revisit every unresolved pair after each pick. No histogram scoring.
function brute(page, width, budget, distance) {
  const papers = page.map((r) => reflect(r.value));
  const points = Array.from({ length: width }, (_, i) =>
    [1, 4, 2, 5, 3, 6, 7, 8].map((site) => ({ cell: i + 1, site }))
  ).flat();
  const pairs = papers.flatMap((_, i) => papers.slice(0, i).map((_, j) => ({ i, j, need: distance })));
  const plan = [];
  while (plan.length < budget) {
    let best = 0,
      pick;
    const differs = (p, i, j) => papers[i][p.cell - 1][p.site] !== papers[j][p.cell - 1][p.site];
    for (const p of points) {
      if (plan.includes(p)) continue;
      let gain = 0;
      for (const { i, j, need } of pairs) if (need > 0 && differs(p, i, j)) gain++;
      if (gain > best) {
        pick = p;
        best = gain;
      }
    }
    if (!pick) break;
    plan.push(pick);
    for (const pair of pairs) if (differs(pick, pair.i, pair.j)) pair.need--;
  }
  return plan;
}
test('greedy ranking matches explicit pair enumeration including duplicate weights and tie breaks', () => {
  let seed = 781;
  const random = (n) => (seed = (seed * 16807) % 2147483647) % n;
  for (const distance of [1, 2])
    for (let k = 0; k < 520; k++) {
      const width = k < 256 ? 1 : k === 519 ? 64 : 1 + random(9);
      const page =
        k < 256
          ? Array.from({ length: 4 }, (_, j) => row(j + 1, [0, 1, 8, 192][Math.floor(k / 4 ** j) % 4]))
          : Array.from({ length: 2 + random(11) }, (_, j) =>
              row(j + 1, ...Array.from({ length: width }, () => (random(2) ? random(256) : 0)))
            );
      const budget = k < 256 ? 8 : 1 + random(8);
      const plan = planPageSites(page, width, { budget, distance });
      assert.deepEqual(plan.question.positions, brute(page, width, budget, distance));
    }
});
