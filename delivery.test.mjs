// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { openKnowledgeImageV5 } from '@knolo/core';
import { deliverReviewed } from './delivery.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url));
const image = read('files.v5');
const objects = new Map(openKnowledgeImageV5(image).materialize().objects.map((o) => [o.id, Buffer.from(o.bytes)]));
const reviewed = read('receipt-drift.json');
const wrong = read('study/phrase-0.2.5.json');
const good = read('study/retry-0.2.5.json');
const span = { entry: 1, start: 1037, end: 1200 };
const bytes = (o, start, end) => objects.get(o).subarray(start, end).toString();

// Unit fixtures made from genuine saved searches. The deliver command uses live responses.
function resultFor(raw) {
  const { imageId, stateRoot, receiptId, queryResult, match, returned } = JSON.parse(raw).receipt;
  const { planRoot, resultRoot } = queryResult;
  const r = { imageId, stateRoot, receiptId, planRoot, resultRoot, match };
  return {
    version: 1,
    receipts: [r],
    hits: returned.map(({ objectId, start, end }) => ({
      ...r, objectId, start, end, kind: 'chunk', excerpt: bytes(objectId, start, end),
    })),
  };
}
function args(current = wrong) {
  return { image, reviewed, current, result: resultFor(current) };
}
const readPart = (q) => ({ ...q, kind: 'chunk', content: bytes(q.objectId, q.start, q.end) });
const refuses = (input) => assert.rejects(deliverReviewed(input), { code: 'ERR_KNOLO_DELIVERY' });

test('use the actual first hit without reading again when it supplies the approved card', async () => {
  const { report, passages } = await deliverReviewed({ ...args(good), maxGets: 0 });
  assert.equal(report.status, 'complete');
  assert.equal(report.gets, 0);
  assert.equal(report.reusedBytes, 1301);
  assert.equal(report.fetchedBytes, 0);
  assert.equal(passages.length, 1);
  assert.equal(passages[0], resultFor(good).hits[0].excerpt);
});

test('a different object needs a read, with no second query and no text from the wrong hit', async () => {
  const calls = [];
  const { report, passages } = await deliverReviewed({
    ...args(),
    get: async (q) => {
      calls.push({ ...q });
      return readPart({ ...q, end: Math.min(q.end, q.start + 500) });
    },
  });
  assert.deepEqual(calls.map((c) => [c.start, c.end]), [[0, 1301], [500, 1301], [1000, 1301]]);
  for (const c of calls) {
    assert.deepEqual(Object.keys(c).sort(), ['end', 'imageId', 'objectId', 'start', 'stateRoot']);
    assert.equal(c.objectId, JSON.parse(reviewed).receipt.returned[0].objectId);
  }
  assert.deepEqual(passages, [resultFor(good).hits[0].excerpt]);
  assert.equal(report.status, 'recovered');
  assert.equal(report.search.covered, false);
  assert.equal(report.search.firstGap.reason, 'missing-object');
  assert.equal(report.searchBytes, 1355);
  assert.equal(report.fetchedBytes, 1301);
  assert.equal(report.reusedBytes, 0);
  assert.equal(report.deliveredBytes, 1301);
  assert.equal(report.gets, 3);
  const log = JSON.stringify(report);
  for (const raw of [good, wrong, reviewed]) {
    const note = JSON.parse(raw);
    for (const text of [note.receipt.query, note.principal, note.receipt.receiptId]) assert.ok(!log.includes(text));
  }
});

test('a requested byte span can be much smaller than the whole approved entry', async () => {
  const input = { ...args(), reviewed: read('receipt-spots.json'), span };
  const fetched = [];
  const get = (q) => { fetched.push([q.start, q.end]); return readPart(q) };
  await refuses({ ...input, get, maxGets: 0 });
  await refuses({ ...input, get, maxBytes: 162 });
  assert.deepEqual(fetched, []);
  const { report, passages } = await deliverReviewed({ ...input, get, maxBytes: 163 });
  assert.deepEqual(fetched, [[1037, 1200]]);
  assert.equal(JSON.parse(passages[0]).id, 'paired-sites/1');
  assert.equal(report.deliveredBytes, 163);
  const short = read('study/short-0.2.5.json');
  const fromSearch = await deliverReviewed({ ...input, ...args(short), reviewed: input.reviewed });
  assert.deepEqual(fromSearch.passages, passages);
  assert.equal(fromSearch.report.reusedBytes, 163);
  assert.equal(fromSearch.report.gets, 0);
});

test('refuse inconsistent search responses and inputs before any get', async () => {
  let calls = 0;
  for (const change of [
    (v) => v.result.hits.pop(),
    (v) => v.result.hits[0].excerpt = 'X' + v.result.hits[0].excerpt.slice(1),
    (v) => v.result.hits[0].receiptId = JSON.parse(reviewed).receipt.receiptId,
    (v) => v.result.hits[0].end--,
    (v) => v.result.receipts[0].stateRoot = 'stale',
    (v) => v.current = reviewed,
    (v) => v.image = Buffer.from('invalid'),
    (v) => v.reviewed = Buffer.from('{}'),
    (v) => v.span = { ...span, end: 0 },
    (v) => v.span = { ...span, entry: 2 },
    (v) => v.maxGets = -1,
    (v) => v.maxBytes = Infinity,
  ]) {
    const v = args();
    change(v);
    await refuses({ ...v, get: () => { calls++; } });
  }
  assert.equal(calls, 0);
});

test('no partial response on denied, altered, stalled, unpinned or over-budget reads', async () => {
  for (const get of [
    undefined,
    () => { throw new Error('private note') },
    (q) => ({ ...readPart(q), content: 'wrong' }),
    (q) => ({ ...readPart(q), stateRoot: 'other' }),
    (q) => ({ ...readPart(q), objectId: 'other' }),
    (q) => ({ ...readPart(q), imageId: 'other' }),
    (q) => ({ ...readPart(q), kind: 'other' }),
    (q) => readPart({ ...q, start: 1 }),
    (q) => readPart({ ...q, end: 0 }),
    (q) => readPart({ ...q, end: q.end + 1 }),
    (q) => readPart({ ...q, end: q.start + 1 }),
  ]) await refuses({ ...args(), get, maxGets: 2 });
});
