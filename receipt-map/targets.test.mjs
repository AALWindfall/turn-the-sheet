// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mountKnowledgeImageV5 } from '@knolo/core';
import { pinPassages } from '../pin-passages.mjs';
import { worksheet, fixtures, gitQuestion, targetFor, reading } from './targets.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url));
const policy = read('policy.json');
test('teaching examples use the original, independently located passages', () => {
  for (const [query, companion, task, name, plan] of [
    [worksheet, 'slate', 'RULE', 'files.v5', 'questions.json'],
    [fixtures, 'slate', 'WORKTREE', 'windows.v5', 'windows-questions.json'],
    [gitQuestion, 'trialatlas', 'GIT', 'windows.v5', 'windows-questions.json'],
  ]) {
    const expected = targetFor(query, companion);
    const bytes = read(name);
    const selected = pinPassages(bytes, policy, JSON.parse(read(plan)));
    const [span] = selected.cases.find(t => t.id === task).need;
    const obj = mountKnowledgeImageV5(bytes).objects.find(o => o.id === span.objectId);
    assert.deepEqual(expected, { imageId: selected.imageId, objectId: span.objectId,
      start: span.start ?? 0, end: span.end ?? obj.bytes.length });
    const hits = [{ ...expected, imageId: 'copy' }, expected];
    assert.deepEqual(reading(expected, hits, 1), { ok: false, rank: 2, missing: 0 });
    assert.deepEqual(reading(expected, hits, 2), { ok: true, rank: 2, missing: 0 });
    hits[1] = { ...expected, end: expected.end - 1 };
    assert.deepEqual(reading(expected, hits, 2), { ok: false, rank: 2, missing: 1 });
  }
  assert.equal(targetFor('unplanned question', 'slate'), null);
  assert.equal(targetFor(worksheet, 'mirror'), null);
});
