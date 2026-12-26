// SPDX-License-Identifier: Apache-2.0
// Keep the original consumer regression questions fixed across both readers.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { RowError } from '../slate.mjs';
import { checkEnvelope } from '../transfer.mjs';
import { recoverRules, routeQueries, simulatePaper } from '../recovery.mjs';

export const consumerQuestions = [
  ['order', 'Was the punch log recorded from the right?'],
  ['offset', 'How can two equal totals hide a missing mark?'],
  ['test', 'Which calibration strip distinguishes the four layouts?'],
  ['symmetry', 'Can symmetry hide the method?'],
  ['unicode', 'Where is the bottom pair in Unicode?'],
  ['blank', 'Can I trim blank advances at the ends?'],
  ['spots', routeQueries.tools],
  ['cross', 'Independent crosscheck with a second pair'],
  ['drift', routeQueries.control],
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
    replay: 'node proof.mjs recover',
  };
}

// The version-specific expectations are assertions AFTER the decision.
// Only the returned bytes, pinned guide and required role govern the retry.
export async function runRoute(index, read, catalog) {
  const path = await recoverRules(read, catalog);
  assert.equal(path.status, 'ready');
  assert.deepEqual(
    path.trace.map(({ card, action }) => [card, action]),
    [...(index === 1 ? [['blank', 'retry']] : []), ['spots', 'use'], ['cross', 'use'], ['drift', 'use']]
  );
  const { marks, evaluation } = simulatePaper(2, path.rules, path.references);
  assert.equal(marks, '011000');
  assert.deepEqual(evaluation.findings, ['scan', 'scan']);
  assert.equal(evaluation.reason, 'guard');
  assert.deepEqual(evaluation.revisit, [{ cell: 1, site: 4 }]);
  assert.equal(evaluation.comparison, null);
  return { tools: versions[index], trace: path.trace, paper: { marks, ...evaluation } };
}

const load = (path) => JSON.parse(readFileSync(path, 'utf8'));
export function readerProgram(folder, tools) {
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
  checkedReceipt,
  catalog,
}) {
  const programs = [root, join(root, 'study')].map((folder, i) => readerProgram(folder, versions[i]));
  const queries = [...consumerQuestions, ...topics];
  const captures = new Map(Object.entries(routeQueries).map(([key, query]) => [query, key]));
  const template = (key, i) =>
    key === 'cross' ? join(root, 'receipt-cross.json') : join(root, 'study', key + '-' + versions[i] + '.json');
  const results = [],
    recovery = [];
  const pack = join(root, 'files.v5');
  assert.equal(new Set(queries.map(([, query]) => query)).size, queries.length);
  for (const [i, program] of programs.entries()) {
    const folder = join(scratch, 'trial-' + i);
    const cfg = mountConfig(root, pin, folder);
    const rows = new Array(queries.length);
    await session(
      cfg,
      async (call) => {
        const check = await call('knolo_verify', { imageId: 'slate' });
        assert.equal(check.results[0].valid, true);
        assert.equal(check.results[0].byteSha256, pin.sha256);
        assert.equal(check.results[0].stateRoot, pin.stateRoot);

        async function search(n) {
          const [key, query] = queries[n];
          if (Object.hasOwn(rows, n)) return rows[n];
          const answer = await call('knolo_search', { query, imageIds: ['slate'], limit: 1 });
          if (key === null) {
            assert.equal(answer.hits.length, 0);
            rows[n] = null;
            return null;
          }
          assert.equal(answer.hits.length, 1);
          const hit = answer.hits[0];
          const { objectId, imageId, stateRoot } = hit;
          assert.equal(imageId, 'slate');
          assert.equal(stateRoot, pin.stateRoot);
          const got = Object.keys(evidence).find((k) => evidence[k].objectId === objectId);
          const id = answer.receipts[0].receiptId;
          assert.equal(hit.receiptId, id);
          assert.match(id, /^qr_[0-9a-f]{24}$/);
          const path = join(folder, n + '.json');
          exportReceipt(id, cfg, path);
          rows[n] = { got, id, path, hit };
          return rows[n];
        }

        async function read(_key, query) {
          const n = queries.findIndex(([, q]) => q === query);
          assert.ok(n >= 0);
          const { path, id, hit } = await search(n);
          const { verify, cite } = checkedReceipt(path, pack);
          assert.equal(verify.receiptId, id);
          assert.equal(cite.pack.byteSha256, pin.sha256);
          // Do not consult the expected tool-specific capture to pick a rule.
          // Compare snapshots only once the complete decision is recorded.
          const note = load(path);
          assert.equal(note.receipt.receiptId, id);
          const { imageId, objectId, stateRoot } = hit;
          const doc = await call('knolo_get', { imageId, objectId, stateRoot });
          assert.equal(hit.start, doc.start);
          assert.equal(hit.end, doc.end);
          assert.equal(hit.excerpt, doc.content);
          return { note, doc, bundleSha256: cite.bundleSha256 };
        }
        // A second search for the primary rule is made here only if needed.
        // Finish the fixed regression matrix afterwards without a second export.
        recovery.push(await runRoute(i, read, catalog));
        for (let n = 0; n < queries.length; n++) await search(n);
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
      assert.equal(row.got, i === 1 && query === question ? 'blank' : key, query);
      const saved = load(join(root, evidence[row.got].filename));
      assert.deepEqual(receipt.returned, saved.receipt.returned);
      // Reproduce the six downloads and the shared crosscheck including byte formatting.
      // Only receipt ID, timestamp and elapsed time can change.
      if (captures.has(query)) {
        checkEnvelope(readFileSync(row.path), load(template(captures.get(query), i)));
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
    fullCardGets: recovery.reduce((n, r) => n + r.trace.length, 0),
    recovery,
  };
}
