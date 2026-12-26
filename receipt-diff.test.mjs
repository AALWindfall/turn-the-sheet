// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { compareReads } from './receipt-diff.mjs';

const sample = (version) =>
  JSON.parse(readFileSync(new URL('./study/tools-' + version + '.json', import.meta.url)));
const before = sample('0.2.2');
const after = sample('0.2.5');
test('offline comparison uses the host decision table and the six original exported files', () => {
  const bytes = (name) => readFileSync(new URL(name, import.meta.url));
  const page = bytes('Turn-the-Sheet.html').toString('utf8').replace(/\r\n/g, '\n');
  const script = page.match(/<script id="compare">([\s\S]*?)<\/script>/u)[1];
  const expected = bytes('receipt-diff.mjs')
    .toString('utf8')
    .replace(/\r\n/g, '\n')
    .replace(/^import .+;\n/m, '')
    .replace(/^export /gm, '');
  assert.equal(script.trim(), expected.trim());
  const records = JSON.parse(
    page.match(/<script type="application\/json" id="notes">([\s\S]*?)<\/script>/u)[1]
  );
  assert.deepEqual(records.reads, JSON.parse(bytes('study/reads.json')));
  assert.equal(Object.keys(records.files).length, 16);
  const pairFiles = Object.values(records.reads)
    .flat()
    .map((item) => item.file);
  assert.equal(new Set(pairFiles).size, 6);
  for (const file of pairFiles) {
    assert.deepEqual(Buffer.from(records.files[file], 'base64'), bytes('study/' + file));
  }
});
// These unit tests exercise the decision table. The CLI verifies both real
// files before it calls this function. It never verifies an edited test double.
test('the two saved plans return different guide sections for the same spelling and image', () => {
  const result = compareReads(before, after);
  assert.equal(result.status, 'review-return');
  assert.deepEqual(result.changes, ['plan', 'hits', 'returned']);
  assert.equal(result.firstDifference, 1);
  assert.deepEqual(result.details, {
    limits: [1, 1],
    hits: [1, 1],
    returned: [1, 1],
    firstTermDifference: 5,
    firstHitDifference: 1,
    returnChange: 'object',
  });
  assert.equal(result.sameRead, false);
  assert.equal(before.receipt.queryResult.plan.textQuery.terms.at(-1).text, 'ends?');
  assert.equal(after.receipt.queryResult.plan.textQuery.terms.at(-1).text, 'ends');
});
test('receipt IDs and timings do not determine which content a host saw', () => {
  const copy = structuredClone(before);
  Object.assign(copy.receipt, { receiptId: 'different', durationMs: 1000, createdAt: 'later' });
  assert.deepEqual(compareReads(before, copy), {
    status: 'same-read',
    changes: [],
    firstDifference: null,
    details: {
      limits: [1, 1],
      hits: [1, 1],
      returned: [1, 1],
      firstTermDifference: null,
      firstHitDifference: null,
      returnChange: null,
    },
    sameRead: true,
  });
  assert.equal(compareReads(before, before).status, 'same-read');
});
test('a change of plan alone is visible even if the result is still the same', () => {
  const copy = structuredClone(before);
  copy.receipt.queryResult.plan = after.receipt.queryResult.plan;
  const result = compareReads(before, copy);
  assert.equal(result.status, 'review-plan');
  assert.equal(result.firstDifference, null);
  assert.equal(result.sameRead, false);
});
test('changing the query, mount, principal, policy or pin prevents a like-for-like comparison', () => {
  for (const alter of [
    (s) => (s.receipt.query += ' '),
    (s) => (s.receipt.imageId += '2'),
    (s) => (s.principal += '2'),
    (s) => s.policy.rules.pop(),
    (s) => (s.pack.byteSha256 += '2'),
    (s) => (s.pack.stateRoot += '2'),
  ]) {
    const copy = structuredClone(before);
    alter(copy);
    assert.equal(compareReads(before, copy).status, 'different-context');
  }
});
test('ordered results include later hits, lengths and byte ranges, with no release for two empty lists', () => {
  const a = structuredClone(before);
  const b = structuredClone(before);
  a.receipt.returned.push(...after.receipt.returned);
  assert.equal(compareReads(a, b).firstDifference, 2);
  assert.equal(compareReads(a, b).details.returnChange, 'removed');
  assert.equal(compareReads(b, a).details.returnChange, 'added');
  b.receipt.returned.push(...structuredClone(after.receipt.returned));
  b.receipt.returned[1].end--;
  assert.equal(compareReads(a, b).firstDifference, 2);
  assert.equal(compareReads(a, b).details.returnChange, 'range');
  b.receipt.returned.reverse();
  assert.equal(compareReads(a, b).firstDifference, 1);
  a.receipt.returned = [];
  assert.equal(compareReads(a, a).status, 'empty');
  assert.equal(compareReads(a, a).sameRead, false);
  const hidden = structuredClone(before);
  hidden.receipt.queryResult.hits.push(...after.receipt.queryResult.hits);
  assert.equal(compareReads(before, hidden).status, 'review-return');
  assert.equal(compareReads(before, hidden).details.firstHitDifference, 2);
  assert.equal(compareReads(before, hidden).details.returnChange, null);
});
test('a larger limit adds a third entry without changing the two shared entries', () => {
  const a = structuredClone(before);
  const r = a.receipt;
  r.queryResult.plan.limit = 2;
  r.returned.push(...after.receipt.returned);
  r.queryResult.hits.push(...after.receipt.queryResult.hits);
  const b = structuredClone(a);
  b.receipt.queryResult.plan.limit = 5;
  b.receipt.returned.push({ objectId: 'third', start: 0, end: 849 });
  b.receipt.queryResult.hits.push({ objectId: 'third', kind: 'chunk' });
  const compared = compareReads(a, b);
  assert.equal(compared.firstDifference, 3);
  assert.deepEqual(compared.details, {
    limits: [2, 5],
    hits: [2, 3],
    returned: [2, 3],
    firstTermDifference: null,
    firstHitDifference: 3,
    returnChange: 'added',
  });
  assert.equal(compareReads(b, a).details.returnChange, 'removed');
  assert.doesNotMatch(JSON.stringify(compared), /third|both ends|box:reader/);
});
test('a nontext plan cannot leak arbitrary limit fields or manufacture a changed term', () => {
  const copy = structuredClone(before);
  copy.receipt.queryResult.plan = { limit: 'private value' };
  const result = compareReads(before, copy);
  assert.equal(result.status, 'review-plan');
  assert.deepEqual(result.details.limits, [1, null]);
  assert.equal(result.details.firstTermDifference, null);
  assert.ok(!JSON.stringify(result).includes('private value'));
});
