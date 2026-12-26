// SPDX-License-Identifier: Apache-2.0
// These small interval fixtures exercise the pure decision only. The host suite
// uses actual exports and crosses the CLI and in-process verification boundaries.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkCoverage } from './coverage.mjs';

const item = (objectId, start = 0, end = 10) => ({ objectId, start, end });
const sample = (...returned) => ({
  pack: { byteSha256: 'example' },
  principal: 'reader',
  policy: { rules: [1, 2] },
  receipt: { imageId: 'one', query: 'a', returned },
});
const first = sample(item('A'), item('B'));

test('coverage reports actual positions including moves, omissions and extra entries', () => {
  const next = sample(item('extra'), item('B'), item('A'));
  next.receipt.query = 'b';
  assert.deepEqual(checkCoverage(first, next), {
    status: 'covered',
    covered: true,
    at: [3, 2],
    firstGap: null,
    queryChanged: true,
  });
  const needs = sample(...[...'ABCDE'].map((x) => item(x)));
  const got = sample(...[...'ABCDF'].map((x) => item(x)));
  assert.deepEqual(checkCoverage(needs, got).firstGap, { entry: 5, reason: 'missing-object' });
  const shifted = sample(...[...'ABCXD'].map((x) => item(x)));
  assert.deepEqual(checkCoverage(needs, shifted), {
    status: 'incomplete',
    covered: false,
    at: [1, 2, 3, 5, null],
    firstGap: { entry: 5, reason: 'missing-object' },
    queryChanged: false,
  });
  assert.equal(checkCoverage(first, sample()).status, 'incomplete');
  assert.equal(checkCoverage(sample(), sample()).status, 'empty-reference');
  assert.equal(checkCoverage(sample(item('A', 1, 1)), first).covered, false);
});

test('require one complete witness on the right object, even when several pieces touch', () => {
  const span = { entry: 2, start: 2, end: 7 };
  const pieces = sample(item('A'), item('B', 2, 4), item('B', 4, 7));
  const gap = checkCoverage(first, pieces, span);
  assert.equal(gap.covered, false);
  assert.deepEqual(gap.firstGap, { entry: 2, reason: 'short-range' });
  pieces.receipt.returned.push(item('B', 1, 8));
  assert.deepEqual(checkCoverage(first, pieces, span).at, [4]);
  assert.equal(checkCoverage(first, pieces).covered, false);
});

test('all small intervals agree with a point-by-point byte oracle', () => {
  const original = sample(item('A'));
  for (let start = 0; start < 10; start++)
    for (let end = start + 1; end <= 10; end++) {
      const needed = Array.from({ length: end - start }, (_, i) => i + start);
      for (let a = 0; a < 10; a++)
        for (let b = a + 1; b <= 10; b++) {
          const bytes = new Set(Array.from({ length: b - a }, (_, i) => i + a));
          const expected = needed.every((byte) => bytes.has(byte));
          assert.equal(
            checkCoverage(original, sample(item('A', a, b)), { entry: 1, start, end }).covered,
            expected
          );
        }
    }
});

test('publication, mount, principal and policy stay fixed, including labels and rule order', () => {
  for (const change of [
    (x) => (x.pack.reference = 'changed'),
    (x) => (x.receipt.imageId = 'other'),
    (x) => (x.principal = 'other'),
    (x) => x.policy.rules.reverse(),
  ]) {
    const other = structuredClone(first);
    change(other);
    const result = checkCoverage(first, other);
    assert.equal(result.status, 'different-scope');
    assert.deepEqual(result.at, []);
    assert.equal(result.covered, false);
  }
});

test('a requested interval must be entirely inside an actual reviewed entry', () => {
  const source = sample(item('A', 2, 10));
  const ok = { entry: 1, start: 2, end: 10 };
  assert.equal(checkCoverage(source, first, ok).covered, true);
  for (const bad of [
    null,
    {},
    { entry: 0 },
    { entry: 1.2 },
    { entry: '1' },
    { entry: 2 },
    { start: 1 },
    { start: 10 },
    { start: NaN },
    { end: 11 },
    { end: 3.5 },
    { end: Infinity },
    { end: 0 },
    { unexpected: true },
  ]) {
    const span = bad && Object.keys(bad).length ? { ...ok, ...bad } : bad;
    assert.throws(() => checkCoverage(source, first, span), TypeError);
  }
});
