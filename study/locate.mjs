// SPDX-License-Identifier: Apache-2.0
// Run with the page stream from fixtures.py --pages. Keep repeated rows.
// An independent reflection in fixtures.py supplies the simulated back.
import assert from 'node:assert/strict';
import { createInterface } from 'node:readline';
import { planPageSites } from '../locator.mjs';

const options = [
  { budget: 6, distance: 1 },
  { budget: 8, distance: 2 },
];
const results = options.map((o) => ({ ...o, candidates: 0, flips: 0, wrong: 0, vulnerableRows: 0 }));
const held = { duplicate: 0, distance: 0, budget: 0 };
let pages = 0,
  rows = 0,
  groups = 0,
  compared = 0,
  shared = 0;
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const source = JSON.parse(line);
  const page = source.map(({ page, row, value }) => ({ page, row, value }));
  pages++;
  rows += page.length;
  for (const width of new Set(page.map((x) => x.value.length))) {
    const group = source.filter((x) => x.value.length === width);
    if (group.length < 2) continue;
    groups++;
    compared += group.length;
    const plans = options.map((o) => planPageSites(page, width, o));
    for (const { row, back } of group) {
      const answers = plans.map(({ question, match }, i) => {
        const bits = question.positions.map(({ cell, site }) => (back[cell - 1] >> (site - 1)) & 1).join('');
        const r = match(bits);
        assert.ok(r.rows.includes(row));
        if (r.status === 'candidate') {
          assert.deepEqual(r.rows, [row]);
          results[i].candidates++;
          return bits;
        }
        if (i === 1) {
          assert.ok(Object.hasOwn(held, r.status));
          held[r.status]++;
        }
        return null;
      });
      if (answers.includes(null)) continue;
      shared++;
      for (const [index, bits] of answers.entries()) {
        const stat = results[index];
        let vulnerable = false;
        for (let i = 0; i < bits.length; i++) {
          const bad = bits.slice(0, i) + (bits[i] === '1' ? '0' : '1') + bits.slice(i + 1);
          const r = plans[index].match(bad);
          stat.flips++;
          if (index === 1) assert.deepEqual(r, { status: 'none', rows: [] });
          if (r.status === 'candidate') {
            assert.notEqual(r.rows[0], row);
            vulnerable = true;
            stat.wrong++;
          }
        }
        if (vulnerable) stat.vulnerableRows++;
      }
    }
  }
}
assert.deepEqual([pages, rows, groups, compared, shared], [2211, 22323, 4194, 11802, 8582]);
assert.deepEqual(held, { duplicate: 3090, distance: 104, budget: 26 });
assert.deepEqual(
  results.map((x) => [x.candidates, x.flips, x.wrong, x.vulnerableRows]),
  [
    [8712, 12907, 10420, 8279],
    [8582, 23889, 0, 0],
  ]
);
console.log(JSON.stringify({ pages, rows, groups, compared, shared, held, results }, null, 2));
