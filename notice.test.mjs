// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  acceptReply,
  makeReply,
  openReview,
  replayReview,
  reviewReferences,
  reviewRules,
} from './crosscheck.mjs';
import { explainPartial } from './notice.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8').replaceAll('\r', '');
const rules = reviewRules(
  ...read('field-guide.md')
    .trim()
    .split(/\n+(?=# )/u)
    .slice(6)
);
const refs = reviewReferences(JSON.parse(read('evidence.json')));
const begin = (input) => openReview(input, rules, refs, '01'.repeat(16));
const answer = (p, marks) => acceptReply(p, makeReply(p.question, marks), rules, refs);
const standard = begin({ back: '4 15 0 124', dots: 6, front: '1 24 0 145' });
const strict = begin({ back: '1 2 4 0 0', dots: 6, strict: true });

test('warn privately about a contradiction even when a different site is unclear', () => {
  const original = answer(standard, '011?00');
  const saved = JSON.stringify(original);
  assert.equal(original.evaluation.decision, 'wait');
  assert.deepEqual(original.evaluation.revisit, [{ cell: 3, site: 5 }]);
  const warning = { reason: 'fixed', certain: [{ cell: 1, site: 4 }], opposed: [] };
  assert.deepEqual(explainPartial(original), warning);
  assert.equal(JSON.stringify(original), saved);
  assert.deepEqual(explainPartial(replayReview(JSON.parse(saved), rules, refs)), warning);
  assert.deepEqual(explainPartial(answer(strict, '101?0')), {
    reason: 'fixed',
    certain: [{ cell: 3, site: 4 }],
    opposed: [],
  });
  assert.equal(explainPartial(standard), null);
  assert.equal(explainPartial(answer(standard, '10?110')), null);
  assert.equal(explainPartial(answer(standard, '011000')), null);
  assert.equal(explainPartial(answer(standard, '100110')), null);
});

test('a split calls for rechecking the group, without attributing fault to a single site', () => {
  const opposed = [
    { cell: 1, site: 1 },
    { cell: 3, site: 5 },
    { cell: 4, site: 1 },
  ];
  assert.deepEqual(explainPartial(answer(standard, '10?010')), { reason: 'split', certain: [], opposed });
  assert.deepEqual(explainPartial(answer(standard, '10?000')), {
    reason: 'both',
    certain: [{ cell: 1, site: 4 }],
    opposed,
  });
});

// Obtain all successful complete answers by enumerating the existing receiver.
// A partial answer is impossible iff no successful completion agrees at all known sites.
for (const p of [
  standard,
  strict,
  begin({ back: '7 7 0 0 0 0 0', dots: 8 }),
  begin({ back: '7 0 78 78 7 7 0', dots: 8 }),
  begin({ back: '⡀⢀⡀⠀⠀⠀⠀', dots: 8, strict: true }),
]) {
  const { pairs, guards } = p.question;
  const sites = pairs
    .flatMap(({ left, right, site }) => [
      { cell: left, site },
      { cell: right, site },
    ])
    .concat(guards);
  const n = sites.length;
  test('all ' + 3 ** n + ' replies for ' + p.input.back, () => {
    const pass = [];
    for (let i = 0; i < 2 ** n; i++) {
      const bits = i.toString(2).padStart(n, '0');
      if (['scan', 'punch'].includes(answer(p, bits).evaluation.decision)) pass.push(bits);
    }
    assert.equal(pass.length, 2);
    let flagged = 0;
    for (let i = 0; i < 3 ** n; i++) {
      const marks = i.toString(3).padStart(n, '0').replaceAll('2', '?');
      const report = answer(p, marks);
      const notice = explainPartial(report);
      const fits = pass.some((bits) => [...marks].every((x, j) => x === '?' || x === bits[j]));
      if (report.evaluation.decision !== 'wait' || fits) {
        assert.equal(notice, null, marks);
        continue;
      }
      flagged++;
      const known = sites.map((_, j) => j).filter((j) => marks[j] !== '?');
      const forced = known.filter((j) => pass.every((bits) => bits[j] !== marks[j]));
      const variable = known.filter((j) => pass.filter((bits) => bits[j] === marks[j]).length === 1);
      const split = !pass.some((bits) => variable.every((j) => bits[j] === marks[j]));
      const ordered = (indices) =>
        indices.map((j) => sites[j]).sort((a, b) => a.cell - b.cell || a.site - b.site);
      assert.deepEqual(
        notice,
        {
          reason: forced.length ? (split ? 'both' : 'fixed') : 'split',
          certain: ordered(forced),
          opposed: split ? ordered(variable) : [],
        },
        marks
      );
    }
    assert.ok(flagged > 0);
    if (p === standard) assert.equal(flagged, 289);
    if (p === strict) assert.equal(flagged, 77);
  });
}
