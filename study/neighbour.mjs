// SPDX-License-Identifier: Apache-2.0
// Simulated answers on one pinned PEF example. No PEF data is bundled.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  acceptReply,
  makeReply,
  openReview,
  replayReview,
  reviewReferences,
  reviewRules,
} from '../crosscheck.mjs';
import { readerPositions } from '../reader.mjs';
import { planPageSites } from '../locator.mjs';

if (!process.argv[2]) throw Error('Usage: node study/neighbour.mjs path/to/8-dot-chart.pef');
const file = readFileSync(process.argv[2]);
const sha = createHash('sha256').update(file).digest('hex');
assert.equal(sha, '399edfbd7314200f7db3d660c321ca357f6593debb38d684845ee76a868caab4');
// Only this exact XML layout. Count empty row elements, keep every explicit blank cell.
const page = file.toString('utf8').split('<page>')[2].split('</page>')[0];
const rows = [...page.matchAll(/<row\s*\/>|<row>([^<]*)<\/row>/gu)].map((m) => m[1] || '');
const front = rows[3];
const strips = rows.filter(Boolean);
assert.equal(strips.length, 16);
assert.equal(new Set(strips).size, 16);
assert.ok(strips.every((line) => line.length === 16));
const scan = (line) =>
  [...line].reverse().map((c) => {
    const x = c.charCodeAt(0) - 0x2800;
    return ((x & 7) << 3) | ((x & 56) >> 3) | ((x & 64) << 1) | ((x & 128) >> 1);
  });
const paper = scan(front),
  next = scan(rows[4]);
assert.deepEqual(
  paper.map((m, i) => m ^ next[i]),
  Array(8).fill([1, 0]).flat()
);
const remove = (site) => {
  const dot = 1 << (site - 1);
  assert.ok(paper[0] & dot);
  return paper.with(0, paper[0] ^ dot);
};
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replaceAll('\r', '');
const rules = reviewRules(
  ...read('field-guide.md')
    .trim()
    .split(/\n+(?=# )/u)
    .slice(6)
);
const refs = reviewReferences(JSON.parse(read('evidence.json')));
console.log('SHA-256', sha);
console.log('Page 2, rows 4 and 5. Eight sites differ across 16 explicit cells.');
for (const order of ['scan', 'punch'])
  for (const strict of [false, true]) {
    const record = order === 'scan' ? paper : paper.toReversed();
    const back = record.map((m) => String.fromCodePoint(0x2800 + m)).join('');
    const pending = openReview({ front, back, strict, dots: 8 }, rules, refs, '01'.repeat(16));
    const q = pending.question;
    function observe(strip) {
      const bits = [];
      for (const { cell, site, index } of readerPositions(q)) bits[index] = (strip[cell - 1] >> (site - 1)) & 1;
      const reply = makeReply(q, bits.join(''));
      const result = acceptReply(pending, reply, rules, refs);
      const saved = replayReview(JSON.parse(JSON.stringify(result)), rules, refs);
      return [reply.marks, saved.evaluation.decision, saved.evaluation.comparison?.outcome ?? 'held'];
    }
    const correct = observe(paper);
    assert.deepEqual(correct, [strict ? '101001' : '1010', order, 'match']);
    // Always ask about row 4, including when the simulated reader checks a different row.
    for (const line of strips) assert.deepEqual(observe(scan(line)), correct);
    // Keep the record fixed. Remove one real dent from the very first cell.
    assert.deepEqual(observe(remove(7)), correct);
    const control = observe(remove(4));
    assert.deepEqual(control, [strict ? '001001' : '0010', 'conflict', 'held']);
    console.log(
      strict ? 'Stronger' : 'Standard',
      '· all 16 rows or missing B1/S7',
      ...correct,
      '· missing B1/S4',
      ...control
    );
  }

const group = rows.map((value, i) => ({ value, page: 2, row: i + 1 })).filter((x) => x.value);
for (const [distance, budget] of [
  [1, 4],
  [2, 8],
]) {
  const plan = planPageSites(group, 16, { budget, distance });
  const sites = plan.question.positions;
  assert.equal(sites.length, budget);
  const marks = (row) => sites.map(({ cell, site }) => (row[cell - 1] >> (site - 1)) & 1).join('');
  assert.equal(marks(paper), '0000'.repeat(distance));
  assert.equal(marks(next), '1000'.repeat(distance));
  let flipped = 0;
  for (const { value, row } of group) {
    const answer = marks(scan(value));
    assert.deepEqual(plan.match(answer), { status: 'candidate', rows: [row] });
    for (let i = 0; i < answer.length; i++) {
      const noisy = answer.slice(0, i) + (answer[i] === '1' ? '0' : '1') + answer.slice(i + 1);
      const result = plan.match(noisy);
      if (distance === 2) assert.deepEqual(result, { status: 'none', rows: [] });
      else {
        assert.equal(result.status, 'candidate');
        assert.notEqual(result.rows[0], row);
      }
      flipped++;
    }
  }
  console.log({
    sites,
    row4: marks(paper),
    row5: marks(next),
    flipped,
    outcome: distance === 1 ? 'wrong row' : 'no match',
  });
}
