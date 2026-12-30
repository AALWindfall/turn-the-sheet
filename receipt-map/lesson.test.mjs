// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mountKnowledgeImageV5 } from '@knolo/core';
import { passage, practice, readWorksheet, required } from './lesson.mjs';
import { compare, present } from './map.mjs';
import { worksheet } from './targets.mjs';
import { readRule } from '../spots.mjs';

const image = readFileSync(new URL('../files.v5', import.meta.url));
const card = mountKnowledgeImageV5(image).objects.find(o => o.id === passage.objectId).bytes;
const text = end => new TextDecoder('utf-8', { fatal: true }).decode(card.subarray(0, end));
const hit = end => ({ ...passage, receiptId: 'second', start: 0, end, excerpt: text(end) });
const copies = [1, 2].map(n => ({ ...hit(1200), receiptId: 'first', imageId: 'copy', objectId: 'copy' + n }));
const pair = { left: 1, right: 4, site: 1 };

test('a correct prefix can omit the rule or end inside it', () => {
  assert.equal(required, 163);
  assert.equal(text(1199).at(-1), '}');
  assert.equal(text(1200).at(-1), '}');
  assert.ok(text(1200).length < 1199);
  assert.throws(() => readRule(text(1199)), { code: 'rule' });
  assert.ok(!text(1200).includes(practice.back));
  for (const end of [1199, 1200]) {
    const reference = { query: worksheet, response: { hits: [...copies, hit(end)],
      receipts: [{ receiptId: 'first', imageId: 'copy' }, { receiptId: 'second', imageId: 'slate' }] } };
    const first = present(reference, 2);
    assert.equal(compare(reference, first, 2).ok, true);
    assert.equal(compare(reference, first).ok, false);
    assert.deepEqual(readWorksheet(first.rows), { state: 'missed', bytes: 0 });
    const all = present(reference);
    assert.equal(compare(reference, all).ok, true);
    assert.deepEqual(readWorksheet(all.rows), end === 1200 ?
      { state: 'ask', bytes: 163, rank: 3, pair } : { state: 'short', bytes: 162, rank: 3 });
  }
});

test('use only the designated hit, length, byte range and complete rule', () => {
  const complete = hit(1200);
  const short = hit(1199);
  assert.equal(readWorksheet([{ ...complete, imageId: 'copy' }]).state, 'missed');
  assert.equal(readWorksheet([{ ...complete, objectId: 'extra' }]).state, 'missed');
  assert.equal(readWorksheet([short, complete]).state, 'short');
  assert.equal(readWorksheet([{ ...short, end: 1200 }]).state, 'invalid');
  assert.equal(readWorksheet([{ ...complete, start: 1 }]).state, 'invalid');
  assert.equal(readWorksheet([{ ...complete, excerpt: text(1199) + ' ' }]).state, 'invalid');
  assert.equal(readWorksheet([hit(passage.start - 1)]).bytes, 0);
  const extra = { ...complete, end: 1204, excerpt: complete.excerpt + 'oops' };
  assert.deepEqual(readWorksheet([extra]), readWorksheet([complete]));
  assert.deepEqual(readWorksheet([hit(card.length)]), readWorksheet([complete]));
});

test('a request carries no observation, and a simulated answer needs the rule', () => {
  assert.deepEqual(readWorksheet([hit(1200)]), { state: 'ask', bytes: 163, rank: 1, pair });
  for (const [marks, expected] of Object.entries({
    '01': 'scan', '10': 'punch', '00': 'conflict', '11': 'conflict', '?0': 'wait', '1?': 'wait',
  })) {
    assert.equal(readWorksheet([hit(1200)], marks).simulated, expected);
    assert.equal(readWorksheet([hit(1199)], marks).simulated, undefined);
    assert.equal(readWorksheet([], marks).simulated, undefined);
  }
  assert.throws(() => readWorksheet([hit(1200)], '12'), { code: 'marks' });
});
