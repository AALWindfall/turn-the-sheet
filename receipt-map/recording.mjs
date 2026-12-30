// SPDX-License-Identifier: Apache-2.0
// The pinned recording links each stdout to its exports. A receipt cannot
// authenticate stdout. Both the CLI and the offline reader replay these bytes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const paths = r => r.returned.map(hit => hit.objectId);

// read takes a project-relative name. verify runs both verbs on the same
// image and the exact UTF-8 export, including the final LF.
export async function replayWindows(read, verify) {
  function pinned(name, digest) {
    const bytes = read(name);
    assert.equal(sha(bytes), digest, 'Unexpected file digest for ' + name);
    return bytes;
  }

  const recording = pinned('receipt-map/recording.json',
    '7827708a65a146a57f80b60057284ff8b6c4858c13f2e25030cb0a0c3a74781a');
  const { packs, cases, policySha256 } = JSON.parse(recording);
  const policy = JSON.parse(pinned('policy.json', policySha256));
  const images = {
    skills: pinned('windows.v5', packs.skills.sha256),
    trialatlas: pinned('trialatlas.v5', packs.trialatlas.sha256)
  };

  const seen = new Set();
  async function replay({ raw, verify: expected, cite }, query, id) {
    const bytes = Buffer.from(raw, 'utf8');
    const { receipt: r, pack, policy: rules, redacted } = JSON.parse(raw);
    assert(!seen.has(r.receiptId), 'Repeated receipt');
    assert.equal(r.query, query);
    assert.equal(r.imageId, id);
    assert.equal(r.hitCount, r.returned.length);
    assert.equal(r.queryResult.plan.limit, 3);
    assert.deepEqual(rules, policy);
    assert.deepEqual(redacted, { caller: true });
    assert(!('caller' in r || 'recordDigest' in r));

    const { sha256: byteSha256, stateRoot } = packs[id];
    assert.deepEqual(pack, { byteSha256, stateRoot });
    assert.equal(r.byteSha256, byteSha256);
    assert.equal(r.stateRoot, stateRoot);
    assert.deepEqual(cite.pack, pack);
    assert.equal(cite.bundleSha256, 'sha256-' + sha(bytes));

    const result = await verify(images[id], bytes);
    assert.deepEqual(result.verify, expected);
    assert.deepEqual(result.cite, cite);
    assert(expected.ok && expected.redactedCaller && expected.decision === 'allow');
    assert.equal(expected.integrity, 'record-and-replay');
    assert.equal(expected.receiptId, r.receiptId);
    assert.equal(expected.byteSha256, byteSha256);
    assert.equal(expected.stateRoot, stateRoot);
    seen.add(r.receiptId);
    return r;
  }

  const rows = [];
  for (const { query, mounts, before, after } of cases) {
    assert.deepEqual([...mounts].sort(), ['skills', 'trialatlas']);
    assert.equal(before.receipts.length, 2);
    assert.equal(after.receipts.length, 1);
    const both = [];
    for (const [i, id] of mounts.entries()) {
      both.push(await replay(before.receipts[i], query, id));
    }
    const scoped = await replay(after.receipts[0], query, 'skills');
    rows.push(compare({ query, mounts, before, after }, both, scoped));
  }

  const sum = field => rows.reduce((n, row) => n + Number(row[field]), 0);
  const result = {
    receipts: seen.size, cases: rows.length,
    before: sum('originalOK'), after: sum('scopedOK'),
    covered: sum('covered'), total: sum('originalHits'),
    retained: sum('retained'), excluded: sum('excluded'), mapped: sum('mapped'),
    empty: sum('empty'), unpairedEmpty: rows.filter(row => row.empty && !row.originalOK).length
  };
  assert.equal(sum('windows'), 16);
  assert.equal(sum('mappedOK'), 8);
  assert.deepEqual(result, {
    receipts: 24, cases: 8, before: 3, after: 8, covered: 11, total: 22,
    retained: 16, excluded: 6, mapped: 22, empty: 2, unpairedEmpty: 1
  });
  return result;
}

function compare({ query, mounts, before, after }, both, scoped) {
  const windows = both.find(r => r.imageId === 'skills');
  const other = both.find(r => r.imageId === 'trialatlas');
  const printed = both[0];
  const ids = both.flatMap(paths);
  // Paths are unambiguous object IDs in these fixtures. Fail on a collision.
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(before.stdout, { query, paths: ids, receiptId: printed.receiptId });
  const { imageId, stateRoot, hitCount, returned, receiptId } = scoped;
  assert.deepEqual(after.stdout, { query, imageId, stateRoot, hitCount, returned, receiptId, paths: paths(scoped) });
  assert.deepEqual(returned, windows.returned, 'Windows objects, ranges or relative order changed');

  // Reconstruct a second option from the original pair, keeping both sources.
  // Even when neither has hits, each searched pack needs its own receipt.
  const covered = new Set(paths(printed));
  const perSource = new Map(both.map(r => [r.imageId, r]));
  const mapped = mounts.flatMap(id => paths(perSource.get(id)));
  assert.deepEqual(mapped, before.stdout.paths);
  return {
    originalOK: printed.imageId === 'skills' && ids.every(id => covered.has(id)),
    originalHits: ids.length, covered: ids.filter(id => covered.has(id)).length,
    scopedOK: scoped.imageId === 'skills' && scoped.hitCount === after.stdout.paths.length,
    retained: scoped.hitCount, windows: windows.hitCount, excluded: other.hitCount,
    mappedOK: mounts.every(id => perSource.has(id)), mapped: mapped.length,
    empty: !ids.length
  };
}
