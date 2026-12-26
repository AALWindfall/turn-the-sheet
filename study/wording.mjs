// SPDX-License-Identifier: Apache-2.0
// A fixed workload for two clients. The caller supplies the required role.
// A nonempty search never supplies a role for an unsupported request.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readerProgram } from './readers.mjs';
import { checkEnvelope } from '../transfer.mjs';

function totals(searches) {
  return {
    calls: searches.length,
    entries: searches.reduce((sum, s) => sum + s.cards.length, 0),
    bytes: searches.reduce((sum, s) => sum + s.bytes, 0),
  };
}

export function summarize(rows) {
  const known = rows.filter((r) => r.need !== null),
    other = rows.filter((r) => r.need === null);
  const first = known.map((r) => r.first),
    retry = known.flatMap((r) => (r.retry ? [r.first, r.retry] : [r.first]));
  const wide = known.map((r) => r.wide),
    direct = known.map((r) => r.direct);
  const score = (searches, final = searches) => ({
    ...totals(searches),
    covered: final.filter((s) => Number.isInteger(s.rank) && s.rank > 0 && s.rank <= s.cards.length).length,
  });
  return {
    first: score(first),
    wider: score(wide),
    withRetry: score(
      retry,
      known.map((r) => r.retry ?? r.first)
    ),
    direct: score(direct),
    unsupported: {
      ...totals(other.map((r) => r.first)),
      nonempty: other.filter((r) => r.first.cards.length).length,
    },
  };
}

export async function compareWording({
  client,
  root,
  scratch,
  pin,
  evidence,
  mountConfig,
  session,
  exportReceipt,
  catalog,
}) {
  const versions = ['0.2.2', '0.2.5'];
  const programs = versions.map((v, i) => readerProgram(i ? join(root, 'study') : root, v));
  const { compareVerified, coverageVerified } = await import('./host.mjs');
  const image = readFileSync(join(root, 'files.v5'));
  const references = Object.fromEntries(
    Object.entries(evidence).map(([key, record]) => [key, readFileSync(join(root, record.filename))])
  );
  const keyFor = new Map(Object.entries(evidence).map(([key, entry]) => [entry.objectId, key]));
  const { cases } = JSON.parse(readFileSync(join(root, 'study', 'requests.json')));
  assert.deepEqual(
    cases.map((r) => r.id),
    Array.from({ length: 12 }, (_, i) => i + 1)
  );
  assert.deepEqual(
    cases.map((r) => r.need),
    [...Object.keys(evidence), null, null, null]
  );
  const runs = [],
    firstReads = new Map();
  const ids = new Set(),
    examples = new Map();
  for (const [index, version] of versions.entries()) {
    const dir = join(scratch, 'wording-' + index);
    const cfg = mountConfig(root, pin, dir, 9);
    const rows = [];
    let searches = 0,
      gets = 0;
    await session(
      cfg,
      async (call) => {
        const proof = (await call('knolo_verify', { imageId: 'slate' })).results[0];
        assert.ok(proof.valid && proof.byteSha256 === pin.sha256 && proof.stateRoot === pin.stateRoot);
        async function search(need, query, limit, tag, example) {
          const { hits, receipts } = await call('knolo_search', { query, imageIds: ['slate'], limit });
          assert.ok(hits.length <= limit && receipts.length === 1);
          const id = receipts[0].receiptId;
          assert.match(id, /^qr_[0-9a-f]{24}$/);
          assert.ok(!ids.has(id));
          ids.add(id);
          const path = join(dir, ++searches + '.json');
          exportReceipt(id, cfg, path);
          const raw = readFileSync(path);
          if (example) examples.set(example, raw);
          const { receipt: r } = JSON.parse(raw);
          assert.equal(r.receiptId, id);
          assert.equal(r.query, query);
          assert.equal(r.queryResult.plan.limit, limit);
          assert.deepEqual(
            r.returned,
            hits.map(({ objectId, start, end }) => ({ objectId, start, end }))
          );
          const read = coverageVerified(image, need === null ? raw : references[need], raw);
          const cards = hits.map((h) => {
            assert.ok(h.receiptId === id && h.stateRoot === pin.stateRoot && h.imageId === 'slate');
            assert.ok(keyFor.has(h.objectId));
            assert.deepEqual(
              Buffer.from(h.excerpt),
              Buffer.from(catalog.documents[h.objectId]).subarray(h.start, h.end)
            );
            return keyFor.get(h.objectId);
          });
          const bytes = hits.reduce((sum, h) => sum + h.end - h.start, 0);
          const rank = need !== null && read.covered ? read.at[0] : null;
          if (rank !== null) {
            const { imageId, objectId, stateRoot, start, end, excerpt } = hits[rank - 1];
            assert.equal(cards[rank - 1], need);
            const doc = await call('knolo_get', { imageId, objectId, stateRoot });
            gets++;
            assert.deepEqual(
              [doc.imageId, doc.objectId, doc.stateRoot, doc.start, doc.end, doc.content],
              [imageId, objectId, stateRoot, start, end, excerpt]
            );
          }
          const out = { cards, rank, bytes };
          if (tag) {
            if (!index) firstReads.set(tag, raw);
            else out.change = compareVerified(image, firstReads.get(tag), raw).status;
          }
          return out;
        }
        for (const style of ['phrase', 'question']) {
          for (const { id, need, ...item } of cases) {
            const query = item[style];
            const sample = id === 9 && style === 'phrase';
            const first = await search(need, query, 1, style + id, sample && 'phrase-' + version);
            const row = { id, style, need, first };
            if (need !== null) {
              // One measured retry, chosen only after checking the first return.
              const approved = evidence[need].query;
              if (first.rank === null)
                row.retry = await search(need, approved, 1, null, sample && index === 1 && 'retry-' + version);
              row.wide = await search(need, query, 9);
              row.direct = await search(need, approved, 1);
            }
            rows.push(row);
          }
        }
      },
      programs[index]
    );
    runs.push({ version, searches, gets, summary: summarize(rows), rows });
  }
  // Fixed workload checks come after all decisions.
  assert.equal(examples.size, 3);
  for (const [key, live] of examples) {
    const raw = readFileSync(join(root, 'study', key + '.json'));
    assert.equal(compareVerified(image, raw, live).status, 'same-read');
    checkEnvelope(live, JSON.parse(raw));
  }
  for (const run of runs) {
    const { first, wider, withRetry, direct, unsupported } = run.summary;
    assert.deepEqual([first.covered, wider.covered, withRetry.covered, direct.covered], [12, 18, 18, 18]);
    assert.deepEqual([run.searches, run.gets, unsupported.nonempty], [66, 54, 6]);
  }
  const misses = runs[1].rows.filter((r) => r.retry);
  const stableMisses = misses.filter(
    (r) => r.first.change === 'same-read' || r.first.change === 'review-plan'
  ).length;
  assert.equal(stableMisses, 4);
  return { client, byteBasis: 'UTF-8 search excerpt bytes only', stableMisses, runs };
}
