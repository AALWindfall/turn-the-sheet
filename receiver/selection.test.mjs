// SPDX-License-Identifier: Apache-2.0
import { strict as assert } from 'node:assert';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { mountKnowledgeImageV5 } from '@knolo/core';
import { reviewSelection, displayText, interval } from './selection.mjs';

const read = file => readFileSync(new URL(file, import.meta.url));
const data = file => read('dispatch' + file);
const citation = data('.cite.json');
const files = label => [data('.v5'), data('-review.json'), data('-' + label + '.json')];

test('the same ten characters refer to different dispatches', async () => {
  const slip = '封签完好，准予移交。';
  for (const [label, missing] of [['first', 30], ['short', 3], ['full', 0]]) {
    const input = files(label);
    const init = await reviewSelection(input, { citation });
    assert.ok(init.citationChecked);
    assert.equal(init.reference.length, 2);
    assert.doesNotMatch(JSON.stringify(init), /A17|A91|dispatch|封签/);
    const options = { expected: init.hashes, citation };
    const { text } = await reviewSelection(input, { ...options, show: 2 });
    const visible = displayText(text);
    assert.equal(visible.indexOf(slip), 34);
    assert.equal(visible.lastIndexOf(slip), 87);
    assert.ok(!visible.includes('\r'));
    for (const [i, start, gap] of [[34, 51, 0], [87, 165, missing]]) {
      const pick = { entry: 2, start: i, end: i + slip.length };
      const answer = await reviewSelection(input, { ...options, pick });
      assert.deepEqual(answer.selected, { entry: 2, start, end: start + 30 });
      assert.equal(answer.row.missing, gap);
      assert.equal(answer.row.overlap, 30 - gap);
      assert.equal(answer.row.position, 2);
      assert.ok(!answer.queryChanged && answer.relation === 'differentId');
      assert.deepEqual(answer.draft.need, [{ objectId: init.reference[1].objectId, start, end: start + 30 }]);
      assert.equal(answer.draft.bundleSha256, JSON.parse(citation).bundleSha256);
      assert.doesNotMatch(JSON.stringify(answer), /A17|A91|封签/);
    }
  }
});

test('a screen position maps back to the original bytes including BOM, CR, CRLF and astral scalars', () => {
  const text = '\ufeff中\r\n🌏\ré\nX';
  const ref = { start: 17, end: 34 };
  assert.equal(displayText(text), '\ufeff中\n🌏\né\nX');
  const offsets = [17, 20, 23, 25, null, 29, 30, 32, 33, 34];
  for (let a = 0; a < offsets.length; a++) for (let b = a; b < offsets.length; b++) {
    if (a === b || !offsets[a] || !offsets[b]) assert.throws(() => interval(text, ref, 1, a, b), /range/);
    else assert.deepEqual(interval(text, ref, 1, a, b), { entry: 1, start: offsets[a], end: offsets[b] });
  }
  for (const [a, b] of [[0, 10], [-1, 2], [1.5, 3], [5, 4], [0, NaN]])
    assert.throws(() => interval(text, ref, 1, a, b), /range/);
  assert.throws(() => interval('\ud800', { start: 0, end: 3 }, 1, 0, 1), /range/);
});

test('a verified but shorter reference never reveals the unreviewed tail', async () => {
  const input = files('full');
  input[1] = files('first')[2];
  const init = await reviewSelection(input);
  const expected = init.hashes;
  const p = await reviewSelection(input, { show: 2, expected });
  assert.equal(Buffer.byteLength(p.text), 81);
  assert.ok(p.text.endsWith('封签完好，准予移交。') && !p.text.includes('A91'));
  await assert.rejects(reviewSelection(input, { show: 2, expected, citation }), /citation/);
  await assert.rejects(reviewSelection(input, { pick: { entry: 2, start: 87, end: 97 }, expected }), /range/);
  await assert.rejects(reviewSelection(files('full'), { show: 2, expected }), /changed/);
  await assert.rejects(reviewSelection(input, { show: 3, expected }), /range/);
  await assert.rejects(reviewSelection(input, { show: 2 }), /changed/);
});

test('the worksheet contains a 163-byte rule after multilingual text', async () => {
  const input = [read('../files.v5'), read('../receipt-spots.json'), read('current.json')];
  const { hashes: expected, reference } = await reviewSelection(input);
  const view = await reviewSelection(input, { show: 1, expected });
  const marker = '{"id":"paired-sites/1"';
  const start = displayText(view.text).indexOf(marker);
  assert.equal(start, 944);
  const pick = { entry: 1, start, end: start + 163 };
  const answer = await reviewSelection(input, { expected, pick });
  assert.equal(answer.row.missing, 1);
  const x = answer.selected;
  assert.deepEqual(x, { entry: 1, start: 1037, end: 1200 });
  const object = mountKnowledgeImageV5(input[0]).objects.find(o => o.id === reference[0].objectId);
  assert.equal(JSON.parse(Buffer.from(object.bytes.subarray(x.start, x.end))).id, 'paired-sites/1');
});

test('reject stale files, split characters and mismatched citations before displaying text', async () => {
  const input = files('first');
  const { hashes: expected } = await reviewSelection(input);
  await assert.rejects(reviewSelection(files('full'), { show: 2, expected }), /changed/);
  await assert.rejects(reviewSelection(input, { pick: { entry: 2, start: 16, end: 17 }, expected }), /range/);
  const wrong = JSON.parse(citation);
  wrong.bundleSha256 = 'sha256-' + 'a'.repeat(64);
  await assert.rejects(reviewSelection(input, { show: 2, expected, citation: Buffer.from(JSON.stringify(wrong)) }), /citation/);
  input[0][50] ^= 1;
  await assert.rejects(reviewSelection(input, { show: 2, expected }));
});
