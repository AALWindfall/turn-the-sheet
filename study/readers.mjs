// SPDX-License-Identifier: Apache-2.0
// Keep the original consumer regression questions fixed across both readers.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { RowError } from '../slate.mjs';
import { checkEnvelope } from '../transfer.mjs';

export const consumerQuestions = [
  ['order', 'Was the punch log recorded from the right?'],
  ['offset', 'How can two equal totals hide a missing mark?'],
  ['test', 'Which calibration strip distinguishes the four layouts?'],
  ['symmetry', 'Can symmetry hide the method?'],
  ['unicode', 'Where is the bottom pair in Unicode?'],
  ['blank', 'Can I trim blank advances at the ends?'],
  ['spots', 'Which paired observation can test both ends?'],
  ['cross', 'Independent crosscheck with a second pair'],
  ['drift', 'Can counting drift by one cell?'],
  [null, 'weather forecast'],
  [null, 'guitar tuning'],
];

const question = consumerQuestions.find(([key]) => key === 'spots')[1];
const versions = ['0.2.2', '0.2.5'];
export function describeExample({ notes, report }, evidence, pin) {
  assert.equal(report.status, 'review-return');
  assert.deepEqual(report.changes, ['plan', 'hits', 'returned']);
  const reads = notes.map((note, i) => {
    assert.equal(note.pack.byteSha256, pin.sha256);
    assert.equal(note.pack.stateRoot, pin.stateRoot);
    const r = note.receipt;
    assert.equal(r.query, question);
    const card = evidence[i ? 'blank' : 'spots'];
    assert.equal(r.returned.length, 1);
    assert.equal(r.returned[0].objectId, card.objectId);
    const lastTerm = r.queryResult.plan.textQuery.terms.at(-1).text;
    assert.equal(lastTerm, i ? 'ends' : 'ends?');
    return { tools: versions[i], lastTerm, card: card.title, objectId: card.objectId };
  });
  return {
    question,
    reads,
    ...report,
    action: 'Hold the second result. Search for paired observation and check the returned section before use.',
  };
}

const load = (path) => JSON.parse(readFileSync(path, 'utf8'));
function readerProgram(folder, tools) {
  const packages = join(folder, 'node_modules');
  const expected = {
    '@knolo/core': '6.2.4',
    '@knolo/mcp': '0.2.4',
    '@knolo/tools': tools,
    '@modelcontextprotocol/server': '2.3.1',
    '@modelcontextprotocol/core': '2.3.1',
    zod: '4.6.7',
  };
  for (const [name, version] of Object.entries(expected)) {
    const path = join(packages, name, 'package.json');
    if (!existsSync(path) || load(path).version !== version)
      throw new RowError('Install the root and study lockfiles as described in study/RETRIEVAL.md', 'readers');
    assert.ok(!existsSync(join(packages, name, 'node_modules')), 'Use a clean, hoisted install');
  }
  return join(packages, '@knolo/mcp/bin/knolo-mcp.mjs');
}

export async function compareReaders({
  root,
  scratch,
  pin,
  evidence,
  topics,
  mountConfig,
  session,
  exportReceipt,
  checkPair,
}) {
  const programs = [root, join(root, 'study')].map((folder, i) => readerProgram(folder, versions[i]));
  const queries = [...consumerQuestions, ...topics];
  const captures = new Map([
    [question, 'tools'],
    [evidence.spots.query, 'short'],
    [consumerQuestions.find(([key]) => key === 'drift')[1], 'control'],
  ]);
  const results = [];
  for (const [i, program] of programs.entries()) {
    const folder = join(scratch, 'trial-' + i);
    const cfg = mountConfig(root, pin, folder);
    const rows = [];
    await session(
      cfg,
      async (call) => {
        for (const [n, [key, query]] of queries.entries()) {
          const answer = await call('knolo_search', { query, imageIds: ['slate'], limit: 1 });
          if (key === null) {
            assert.equal(answer.hits.length, 0);
            rows.push(null);
            continue;
          }
          assert.equal(answer.hits.length, 1);
          const { objectId, imageId, stateRoot } = answer.hits[0];
          assert.equal(imageId, 'slate');
          assert.equal(stateRoot, pin.stateRoot);
          const got = Object.keys(evidence).find((k) => evidence[k].objectId === objectId);
          const expected = i === 1 && query === question ? 'blank' : key;
          assert.equal(got, expected, query);
          const id = answer.receipts[0].receiptId;
          assert.match(id, /^qr_[0-9a-f]{24}$/);
          const path = join(folder, n + '.json');
          exportReceipt(id, cfg, path);
          rows.push({ got, id, path });
        }
      },
      program
    );
    results.push(rows);
  }

  const outcomes = [];
  let example;
  for (const [n, [key, query]] of queries.entries()) {
    if (key === null) continue;
    const rows = results.map((xs) => xs[n]);
    const dir = join(scratch, 'pair-' + n);
    mkdirSync(dir, { mode: 0o700 });
    const files = [join(root, 'files.v5'), ...rows.map((r) => r.path)];
    const pair = checkPair(files, dir);
    for (const [i, note] of pair.notes.entries()) {
      const { receipt } = note,
        row = rows[i];
      assert.equal(receipt.receiptId, row.id);
      assert.equal(receipt.query, query);
      const saved = load(join(root, evidence[row.got].filename));
      assert.deepEqual(receipt.returned, saved.receipt.returned);
      // Reproduce each of the six downloads including byte formatting.
      // Only receipt ID, timestamp and elapsed time can change.
      if (captures.has(query)) {
        const name = captures.get(query) + '-' + versions[i] + '.json';
        checkEnvelope(readFileSync(row.path), load(join(root, 'study', name)));
      }
    }
    if (query === question) example = describeExample(pair, evidence, pin);
    const fixed = n >= consumerQuestions.length;
    if (query !== question)
      assert.equal(pair.report.status, fixed || key === 'cross' ? 'same-read' : 'review-plan', query);
    outcomes.push({ key, fixed, status: pair.report.status });
  }
  assert.ok(example);
  return {
    searches: queries.length * 2,
    emptyControls: 4,
    verifiedAndCited: outcomes.length * 2,
    consumer: outcomes.filter((x) => !x.fixed).map(({ key, status }) => ({ key, status })),
    stableFixedQueries: outcomes.filter((x) => x.fixed).length,
    example,
  };
}
