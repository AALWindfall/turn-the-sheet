// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { compareReads } from './receipt-diff.mjs';
import { checkBaseline } from './baseline.mjs';

// Policy tests use saved result fields. The separate host test runs the live verifier.
const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url)));
const pairs = read('study/reads.json');
function fixture(name) {
  const notes = pairs[name].map(({ file }) => read('study/' + file));
  const citations = pairs[name].map(({ sha256 }, i) => ({
    version: 'knolo-verified-answer-v1',
    bundleSha256: 'sha256-' + sha256,
    pack: notes[i].pack,
  }));
  return { ...compareReads(...notes), citations };
}

test('a matching positive baseline passes, a changed plan warns and changed reads stop', () => {
  for (const [key, reason, pass, warning] of [
    ['short', 'same-read', true, false],
    ['control', 'review-plan', true, true],
    ['tools', 'review-return', false, false],
  ])
    assert.deepEqual(checkBaseline(fixture(key)), { pass, warning, reason });
  for (const status of ['different-context', 'empty'])
    assert.deepEqual(checkBaseline({ status }), { pass: false, warning: false, reason: status });
});

test('missing, unrecognized or contradictory comparison results cannot pass', () => {
  for (const value of [null, undefined, {}, { status: 'same-read' }, { status: 'review-plan' }])
    assert.deepEqual(checkBaseline(value), { pass: false, warning: false, reason: 'invalid' });
  for (const key of ['short', 'control']) {
    for (const change of [
      (r) => (r.status = 'private-marker'),
      (r) => (r.sameRead = !r.sameRead),
      (r) => (r.changes = ['hits']),
      (r) => (r.details.returned = [0, 0]),
      (r) => (r.details.hits = [1, 2]),
      (r) => (r.details.firstHitDifference = 1),
      (r) => (r.firstDifference = 2),
      (r) => (r.details.returnChange = 'removed'),
      (r) => r.citations.pop(),
      (r) => (r.citations[0].pack.byteSha256 = '0'.repeat(64)),
      (r) => delete r.citations[1].bundleSha256,
    ]) {
      const r = fixture(key);
      change(r);
      assert.deepEqual(checkBaseline(r), { pass: false, warning: false, reason: 'invalid' });
    }
  }
});
