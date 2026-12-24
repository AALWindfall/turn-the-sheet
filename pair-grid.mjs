// SPDX-License-Identifier: Apache-2.0
// Enumerate every possible two-cell record using a physical grid of columns.
// The single-site baseline chooses whichever candidate agrees with the left answer.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compilePair, readRule } from './spots.mjs';

export function enumerate(rule) {
  const results = [];
  for (const dots of [6, 8]) {
    const count = {
      dots,
      records: 0,
      indistinguishable: 0,
      orientations: 0,
      correct: 0,
      oneMisread: 0,
      wrongWithOneSite: 0,
      conflictsWithTwoSites: 0,
      bothMisreadWrong: 0,
    };
    const size = 2 ** dots;
    const order = [1, 4, 2, 5, 3, 6, 7, 8].slice(0, dots);
    const grid = Array.from({ length: size }, (_, v) =>
      order.map((k) => String(Math.floor(v / 2 ** (k - 1)) % 2))
    );
    for (let a = 0; a < size; a++)
      for (let b = 0; b < size; b++) {
        const p = compilePair([a, b], dots, rule);
        count.records++;
        if (a === b) {
          assert.equal(p.pair, null);
          assert.equal(p.resolve(), 'indistinguishable');
          count.indistinguishable++;
          continue;
        }
        const index = grid[a].findIndex((v, i) => v !== grid[b][i]);
        assert.deepEqual(p.pair, { left: 1, right: 2, site: order[index] });
        for (const [truth, left, right] of [
          ['scan', a, b],
          ['punch', b, a],
        ]) {
          count.orientations++;
          const x = grid[left][index],
            y = grid[right][index];
          if (p.resolve(x + y) === truth) count.correct++;
          if (p.resolve(y + x) !== truth && ['scan', 'punch'].includes(p.resolve(y + x)))
            count.bothMisreadWrong++;
          for (const observation of [x + x, y + y]) {
            count.oneMisread++;
            const single = observation[0] === grid[a][index] ? 'scan' : 'punch';
            if (single !== truth) count.wrongWithOneSite++;
            if (p.resolve(observation) === 'conflict') count.conflictsWithTwoSites++;
          }
          assert.equal(p.resolve('?' + y), 'wait');
          assert.equal(p.resolve(x + '?'), 'wait');
        }
      }
    results.push(count);
  }
  return results;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const guide = readFileSync(new URL('field-guide.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const card = guide
    .trim()
    .split(/\n+(?=# )/u)
    .find((x) => x.includes('paired-sites/1'));
  console.log(JSON.stringify(enumerate(readRule(card)), null, 2));
}
