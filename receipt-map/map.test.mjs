// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { present, compare, firstOnly, question } from './map.mjs';
import { capture, encode, evidenceFiles, parse } from './files.mjs';

const a = { imageId: 'left', receiptId: 'A' };
const b = { imageId: 'right', receiptId: 'B' };
const x = { ...a, objectId: 'x', excerpt: '点', start: 0, end: 3 };
const y = { ...b, objectId: 'y', excerpt: 'y\n', start: 0, end: 2 };
const z = { ...a, objectId: 'z', excerpt: 'z', start: 10, end: 11 };
function fixture(...hits) {
  return { query: 'CRLF fixtures', response: { version: 1, hits, receipts: [a, b] } };
}
const ref = fixture(x, y, z);

test('the trusted host order can interleave receipts', () => {
  const view = present(ref);
  const r = compare(ref, view);
  assert.ok(r.ok);
  assert.deepEqual(r.rows.map(({ source, within }) => [source, within]), [[1, 1], [2, 1], [1, 2]]);
  assert.equal(r.matched, 3);
  assert.equal(compare(ref, { ...view, query: 'ＣＲＬＦ　 fixtures  ' }).ok, true);
  assert.equal(compare(ref, { ...view, query: 'Git' }).matched, 0);
  assert.equal(question('  '), null);
  assert.equal(question('a\u0000b'), null);
  assert.equal(question('\ud800'), null);
  assert.equal(question('点'.repeat(1366)), null);
});

test('an ID-only report never claims byte, excerpt or source proof', () => {
  for (const [input, matched] of [[ref, 2], [fixture(y), 0], [fixture(x, z), 2]]) {
    const r = compare(input, firstOnly(input));
    assert.equal(r.ok, false);
    assert.equal(r.mode, 'paths');
    assert.equal(r.matched, matched);
    assert.deepEqual(r.issues.slice(0, 2), ['paths-only', 'ledger']);
  }
  const one = fixture(x);
  one.response.receipts = [a];
  assert.deepEqual(compare(one, firstOnly(one)).issues, ['paths-only']);
});

test('an identical object at identical offsets under a second alias is ambiguous by path', () => {
  const copies = fixture(x, { ...x, ...b });
  const r = compare(copies, firstOnly(copies));
  assert.deepEqual(r.rows.map(x => x.issue), ['ambiguous', 'ambiguous']);
  const view = present(copies);
  assert.ok(compare(copies, view).ok);
  view.rows.reverse();
  assert.equal(compare(copies, view).matched, 0);
});

test('source ledger includes empty searches and every source beyond the fold', () => {
  for (const input of [fixture(), fixture(x), ref]) {
    const view = present(input, 1);
    assert.ok(compare(input, view, 1).ok);
    for (const sources of [[a], [b], [a, a], [a, b, b], [b, a], [a, { ...b, receiptId: 'B2' }]]) {
      const r = compare(input, { ...view, sources }, 1);
      assert.equal(r.ok, false);
      assert.ok(r.issues.includes('ledger'));
    }
  }
  assert.equal(compare(ref, present(ref, 1), 1).hidden, 2);
  const short = compare(ref, present(ref, 1));
  assert.equal(short.ok, false);
  assert.deepEqual(short.sources.map(s => [s.expected, s.matched]), [[2, 1], [1, 0]]);
  assert.equal(compare(ref, present(ref), 1).ok, false);
  for (const top of [-1, 0, 1.1, null, '1', 1001]) assert.throws(() => present(ref, top));
});

test('missing, extra, repeated, reordered and substituted hits fail even with valid references', () => {
  for (const rows of [[x, y], [x, y, z, z], [x, x, z], [x, z, y], [z, y, x]]) {
    assert.equal(compare(ref, { ...present(ref), rows }).ok, false);
  }
  for (const [change, issue] of [
    [{ imageId: 'left' }, 'source'], [{ receiptId: 'old' }, 'receipt'],
    [{ objectId: 'x' }, 'object'], [{ end: 1 }, 'range'], [{ start: '0' }, 'range'],
    [{ excerpt: 'y' }, 'text'], [{ excerpt: 'y\r\n' }, 'text'], [{ title: '' }, 'row-format'],
  ]) {
    const view = present(ref);
    Object.assign(view.rows[1], change);
    const r = compare(ref, view);
    assert.deepEqual([r.ok, r.matched, r.rows[1].issue], [false, 2, issue]);
  }
  assert.equal(ref.response.hits[1].excerpt, 'y\n');
});

test('malformed data has no pathway to a pass, and reports omit user text and IDs', () => {
  const input = fixture();
  for (const view of [null, {}, [], false, 'x', { ...present(input), extra: true }, { ...present(input), rows: {} }]) {
    assert.equal(compare(input, view).ok, false);
  }
  assert.doesNotMatch(JSON.stringify(compare(ref, present(ref))), /fixtures|excerpt|receiptId|left|right|点/);
});

test('JSON boundary catches escaped duplicate names, invalid UTF-8 and inexact offsets', () => {
  const view = present(ref);
  view.rows[0].excerpt = '"a\\":{}[]:\n🍎';
  assert.deepEqual(parse(encode(view)), view);
  assert.deepEqual(parse('{"x":1,"y":{"x":2},"rows":[1,2,3]}'), { x: 1, y: { x: 2 }, rows: [1, 2, 3] });
  for (const s of ['{"a":1,"\\u0061":2}', '{"x":[{"a":0,"a":1}]}', '"\\ud800"', 'NaN',
    '-0', '1e3', '9007199254740992', '1.00000000000000001', '[', '['.repeat(33) + ']'.repeat(33),
    new Uint8Array([34, 254, 34]), new Uint8Array([239, 187, 191, 49])]) assert.throws(() => parse(s));
});

test('a capture keeps the order and exact file pins. No source strings become filenames', () => {
  const pairs = [{ image: 'a', bundle: 'b' }, { image: 'c', bundle: 'd' }];
  const data = capture(ref.query, ref.response, pairs, x => 'hash-' + x);
  assert.deepEqual(data.pins[1], { image: 'hash-c', bundle: 'hash-d' });
  assert.deepEqual(evidenceFiles(data, pairs).map(x => x.name),
    ['capture.json', 'pack-1.v5', 'receipt-1.json', 'pack-2.v5', 'receipt-2.json']);
  const raw = structuredClone(ref.response);
  const before = capture('ＣＲＬＦ　 fixtures  ', raw, pairs, x => x);
  raw.hits.reverse();
  raw.hits[0].excerpt = 'discarded';
  assert.deepEqual(before.response, ref.response);
  assert.ok(compare(before, present(ref)).ok);
});
