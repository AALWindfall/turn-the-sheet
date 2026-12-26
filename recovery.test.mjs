// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { openKnowledgeImageV5 } from '@knolo/core';
import { reviewReferences } from './crosscheck.mjs';
import { cardTexts, recordedGet, recoverRules, simulatePaper, routeQueries } from './recovery.mjs';

const bytes = (name) => readFileSync(new URL(name, import.meta.url));
const json = (name) => JSON.parse(bytes(name));
const evidence = json('evidence.json');
const catalog = {
  pin: json('pin.json'),
  policy: json('policy.json'),
  evidence,
  guide: bytes('field-guide.md')
    .toString()
    .trim()
    .split(/\n+(?=# )/u),
  documents: cardTexts(openKnowledgeImageV5(bytes('files.v5')).materialize(), evidence),
};
const references = reviewReferences(evidence);
function fixture(index, key) {
  const file = key === 'cross' ? 'receipt-cross.json' : 'study/' + json('study/reads.json')[key][index].file;
  const note = json(file);
  const bundleSha256 = 'sha256-' + createHash('sha256').update(bytes(file)).digest('hex');
  return { note, doc: recordedGet(note, catalog), bundleSha256, file };
}
function run(index, change, retry = true) {
  const called = [];
  const result = recoverRules(
    async (key, query) => {
      assert.equal(query, routeQueries[key]);
      called.push(key);
      const item = fixture(index, key);
      change?.(item, key);
      return item;
    },
    catalog,
    { retry }
  );
  return { called, result };
}

test('one checked search retries, the other proceeds directly, both use all three rules', async () => {
  for (const index of [0, 1]) {
    const { called, result } = run(index);
    const path = await result;
    assert.equal(path.status, 'ready');
    assert.deepEqual(called, index ? ['tools', 'short', 'cross', 'control'] : ['tools', 'cross', 'control']);
    assert.deepEqual(
      path.trace.map((t) => [t.card, t.action]),
      [...(index ? [['blank', 'retry']] : []), ['spots', 'use'], ['cross', 'use'], ['drift', 'use']]
    );
    const { question, marks, evaluation } = simulatePaper(2, path.rules, references);
    assert.equal(marks, '011000');
    assert.equal(question.guards.length, 2);
    assert.deepEqual(evaluation.findings, ['scan', 'scan']);
    assert.equal(evaluation.reason, 'guard');
    assert.equal(evaluation.comparison, null);
    assert.deepEqual(evaluation.revisit, [{ cell: 1, site: 4 }]);
  }
});

test('the simulation cites the searches it used and keeps the rejected search in its trace', async () => {
  for (const i of [0, 1]) {
    const path = await run(i).result;
    for (const entry of path.trace) {
      const { note, doc, bundleSha256, file } = fixture(i, entry.key);
      assert.deepEqual(entry.receipt, { receiptId: note.receipt.receiptId, bundleSha256, file });
      assert.equal(entry.query, note.receipt.query);
      assert.deepEqual([entry.objectId, entry.start, entry.end], [doc.objectId, 0, doc.end]);
    }
    assert.deepEqual(
      Object.values(path.references).map((ref) => ref.bundleSha256),
      path.trace.filter(({ action }) => action === 'use').map(({ receipt }) => receipt.bundleSha256)
    );
    assert.notEqual(path.references.primary.bundleSha256, references.primary.bundleSha256);
    assert.notEqual(path.references.drift.bundleSha256, references.drift.bundleSha256);
    assert.deepEqual(path.references.cross, references.cross);
  }
});

test('the simulation derives every reply from the booklet, including the known failure', async () => {
  const { rules } = await run(1).result;
  const expected = [
    ['100110', 'punch', 'match'],
    ['010110', 'conflict'],
    ['011000', 'conflict'],
    ['011010', 'scan', 'different'],
    ['01010', 'conflict'],
  ];
  for (const [i, [raw, decision, comparison]] of expected.entries()) {
    const { marks, evaluation } = simulatePaper(i, rules, references);
    assert.equal(marks, raw);
    assert.equal(evaluation.decision, decision);
    assert.equal(evaluation.comparison?.outcome, comparison);
  }
});

test('the first unrelated card alone never supplies questions, even after an unsuccessful retry', async () => {
  // Synthetic returns stand in for a future search. These are NOT verifiable receipts.
  for (const [fail, expected] of [
    ['tools', ['tools']],
    ['short', ['tools', 'short']],
    ['cross', ['tools', 'short', 'cross']],
    ['control', ['tools', 'short', 'cross', 'control']],
  ]) {
    const { called, result } = run(
      1,
      (item, key) => {
        if (key !== fail) return;
        Object.assign(item, fixture(1, 'tools'));
        item.note.receipt.query = routeQueries[key];
      },
      fail !== 'tools'
    );
    const stop = await result;
    assert.equal(stop.status, 'hold');
    assert.equal(stop.trace.at(-1).action, 'hold');
    assert.ok(!stop.rules && !stop.question);
    assert.deepEqual(called, expected);
  }
});

test('a failed verification or inconsistent object stops before any alternate search', async () => {
  for (const change of [
    () => {
      throw new Error('verification failed');
    },
    (x) => {
      delete x.doc;
    },
    (x) => {
      delete x.bundleSha256;
    },
    (x) => {
      x.note.policy.rules.reverse();
    },
    (x) => {
      x.note.receipt.receiptId = 'bad';
    },
    (x) => x.doc.end--,
    (x) => {
      x.doc.start = 1;
    },
    (x) => {
      x.doc.imageId = 'other';
    },
    (x) => {
      x.doc.kind = 'other';
    },
    (x) => {
      x.doc.objectId = evidence.spots.objectId;
    },
    (x) => {
      x.doc.stateRoot = 'different';
    },
    (x) => {
      x.doc.content = x.doc.content.replace('Blank', 'Other');
    },
    (x) => {
      x.doc.content = x.doc.content.slice(1);
      x.doc.end--;
    },
    (x) => x.note.receipt.returned[0].end--,
    (x) => {
      x.note.receipt.query = 'unrelated';
    },
    (x) => {
      x.note.receipt.stateRoot = 'other';
    },
    (x) => {
      x.note.receipt.queryResult.hits[0].objectId = evidence.spots.objectId;
    },
    (x) => {
      x.note.receipt.queryResult.hits.length = 0;
    },
    (x) => {
      x.note.pack.byteSha256 = '0'.repeat(64);
    },
    (x) => {
      x.note.receipt.authorization.decision = 'deny';
    },
  ]) {
    const { called, result } = run(1, change);
    await assert.rejects(result, /recovery|verification failed/);
    assert.deepEqual(called, ['tools']);
  }
});

test('independent checks of body and length still apply at the last step', async () => {
  const changed = structuredClone(catalog);
  changed.guide[8] = changed.guide[8].replace('Counting drift', 'Different rule');
  await assert.rejects(
    recoverRules((key) => fixture(0, key), changed),
    /recovery/
  );
  const { result } = run(1, (item, key) => {
    if (key === 'control') item.doc.content += ' ';
  });
  await assert.rejects(result, /recovery/);
});
