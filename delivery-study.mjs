// SPDX-License-Identifier: Apache-2.0
// Run through delivery-study.py. External inputs are pinned data only.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { Before, After, caller, search, withReviewed } from './live-readers.mjs';
import { deliverReviewed } from './delivery.mjs';

const sha = (b) => createHash('sha256').update(b).digest('hex');
const specs = [
  ['0.2.2', Before, 1600],
  ['0.2.5', After, 1600],
  ['0.2.5', After, 256],
];
const sum = (rows, key) => rows.reduce((n, row) => n + row[key], 0);

function data(digest, suffix, max) {
  assert.match(digest, /^[a-f0-9]{64}$/);
  const path = join(process.argv[2], digest + suffix);
  const info = lstatSync(path);
  assert.ok(info.isFile() && info.size > 0 && info.size <= max);
  const bytes = readFileSync(path);
  assert.equal(sha(bytes), digest);
  return bytes;
}

async function run(dir, src, [tools, Service, cap]) {
  const { image, reviewed, note, segments, original } = src;
  const old = note.receipt;
  const limit = cap === 256 ? 1 : old.queryResult.plan.limit;
  const { current, now, result, service } = await search(dir, src, Service, cap, limit);

  // Score search alone independently. All indexed ranges start at byte 0.
  // Allow reordering and trimming. Check each subsequent read starts at the first missing byte.
  const end = old.returned.map((e) => Math.min(e.end, result.hits.find((h) => h.objectId === e.objectId)?.end ?? 0));
  const at = old.returned.map((e, i) => end[i] === e.end ? now.returned.findIndex((h) => h.objectId === e.objectId) + 1 : null);
  const measured = {
    tools, cap, limit, at, planChanged: !isDeepStrictEqual(old.queryResult.plan, now.queryResult.plan),
    returnedChanged: !isDeepStrictEqual(old.returned, now.returned),
    direct: at.length > 0 && !at.includes(null), searchBytes: sum(result.hits, 'end'),
    reusedBytes: end.reduce((n, x) => n + x, 0), gets: 0, fetchedBytes: 0, deliveredBytes: 0,
  };
  const ranges = [];
  async function get(args) {
    measured.gets++;
    const i = old.returned.findIndex((e) => e.objectId === args.objectId);
    assert.ok(i >= 0 && args.start === end[i] && args.end === old.returned[i].end);
    const r = await service.get(args, caller);
    assert.ok(r.start === args.start && r.end > r.start && r.end <= args.end && r.end - r.start <= cap);
    assert.deepEqual(Buffer.from(r.content), original(r));
    end[i] = r.end;
    measured.fetchedBytes += Buffer.byteLength(r.content);
    ranges.push({ entry: i + 1, start: r.start, end: r.end });
    return r;
  }
  const attempt = deliverReviewed({ image, reviewed, current, result, get, maxGets: cap === 256 ? 64 : 32 });
  if (!segments.length) {
    await assert.rejects(attempt, { code: 'ERR_KNOLO_DELIVERY' });
    assert.equal(measured.gets, 0);
    return { ...measured, status: 'empty-rejected' };
  }
  const { passages, report } = await attempt;
  assert.deepEqual(passages.map((s) => Buffer.from(s)), segments);
  measured.deliveredBytes = passages.reduce((n, s) => n + Buffer.byteLength(s), 0);
  assert.deepEqual(end, old.returned.map((e) => e.end));
  assert.equal(measured.reusedBytes + measured.fetchedBytes, measured.deliveredBytes);
  assert.equal(measured.direct, measured.gets === 0);
  for (const key of ['searchBytes', 'reusedBytes', 'gets', 'fetchedBytes', 'deliveredBytes'])
    assert.equal(measured[key], report[key]);
  assert.deepEqual(report.search.at, at);
  assert.deepEqual(report.ranges, ranges);
  if (Service === After && cap === 1600 && !measured.direct) {
    // Each gap in this sample was an absent object, read once for its entire reviewed interval.
    const missing = old.returned.flatMap((e, i) => {
      if (at[i] !== null) return [];
      assert.ok(!now.returned.some((r) => r.objectId === e.objectId));
      return [{ entry: i + 1, start: 0, end: e.end }];
    });
    assert.deepEqual(ranges, missing);
    // A separate counterfactual. Never use this extra search for delivery.
    const { now: wide } = await search(mkdtempSync(join(dir, 'wide-')), src, Service, cap, 1000);
    assert.deepEqual(wide.returned.slice(0, limit), now.returned);
    const positions = old.returned.map((e) => wide.returned.findIndex((r) =>
      e.objectId === r.objectId && r.start <= e.start && r.end >= e.end
    ) + 1 || null);
    measured.wider = {
      limit: 1000, count: wide.returned.length, at: positions,
      searchBytes: sum(wide.returned, 'end'),
      modes: [old, now].map((r) => r.queryResult.plan.textQuery.mode),
    };
  }
  return { ...measured, status: report.status };
}

async function replay(number, record) {
  const image = data(record.imageSha256, '.v5', 32 * 1024 * 1024);
  const input = data(record.receiptSha256, '.json', 1024 * 1024);
  return withReviewed(image, input, async (dir, src) => {
    const { query, queryResult, returned } = src.note.receipt;
    assert.ok(returned.every((e) => e.start === 0 && e.end <= 1600));
    const checks = [];
    for (const spec of specs) checks.push(await run(mkdtempSync(join(dir, 'reader-')), src, spec));
    const [before, after] = checks;
    assert.deepEqual(before.at, returned.map((_, i) => i + 1));
    const firstBytes = after.at[0] === null ? returned[0].end : 0;
    assert.deepEqual(archive[number - 1], [
      record.receiptSha256, after.at, after.fetchedBytes, firstBytes, record.repository === largestSource,
    ]);
    const key = sha(JSON.stringify([record.imageSha256, query, queryResult.plan.limit, returned.map((e) => [e.objectId, e.start, e.end])]));
    return { number, repository: record.repository, key, entries: returned.length, checks };
  });
}

function totals(rows) {
  return specs.map(([tools, , cap], i) => {
    const all = rows.map((r) => r.checks[i]);
    const eligible = all.filter((r) => r.at.length);
    return {
      tools, cap, searches: all.length, emptyRejected: all.length - eligible.length,
      nonempty: eligible.length, segments: sum(rows, 'entries'),
      plansChanged: eligible.filter((r) => r.planChanged).length,
      returnsChanged: eligible.filter((r) => r.returnedChanged).length,
      firstAndAll: eligible.filter((r) => r.at[0] === 1 && r.direct).length,
      firstOnly: eligible.filter((r) => r.at[0] === 1 && !r.direct).length,
      allOnly: eligible.filter((r) => r.at[0] !== 1 && r.direct).length,
      neither: eligible.filter((r) => r.at[0] !== 1 && !r.direct).length,
      direct: eligible.filter((r) => r.direct).length, delivered: eligible.filter((r) => r.deliveredBytes).length,
      searchBytes: sum(all, 'searchBytes'), reusedBytes: sum(all, 'reusedBytes'),
      gets: sum(all, 'gets'), fetchedBytes: sum(all, 'fetchedBytes'), deliveredBytes: sum(all, 'deliveredBytes'),
    };
  });
}

const cases = JSON.parse(readFileSync(0)), rows = [];
// Verify the offline examples against the actual replays. No publisher text is embedded.
const html = readFileSync(new URL('Reader-check.html', import.meta.url), 'utf8');
const archive = JSON.parse(html.split('<script id="archive" type="application/json">')[1].split('</script>')[0]);
const index = JSON.parse(readFileSync(new URL('delivery-index.json', import.meta.url)));
const sizes = new Map();
for (const group of index) sizes.set(group.repository, (sizes.get(group.repository) ?? 0) + group.receipts.length);
const largestSource = [...sizes].sort((a, b) => b[1] - a[1])[0][0];
assert.equal(archive.length, 277);
assert.deepEqual(archive.map(([digest]) => digest), index.flatMap((g) => g.receipts.map(([, digest]) => digest)));
const saved = JSON.parse(html.split('<script id="saved" type="application/json">')[1].split('</script>')[0]);
assert.deepEqual(saved.map((s) => s.input), [43, 39, 138, 35]);
for (const [number, record] of cases) {
  try {
    const row = await replay(number, record);
    const example = saved.find((s) => s.input === number);
    if (example) {
      const [before, after] = row.checks;
      assert.equal(record.receiptSha256, example.reviewedSha256);
      assert.deepEqual(before.at, example.before.at);
      assert.deepEqual(after.at, example.after.at);
      assert.equal(before.direct, example.before.usable);
      assert.equal(after.direct, example.after.usable);
      assert.equal(after.gets, example.probe?.gets ?? 0);
      assert.equal(after.fetchedBytes, example.probe?.bytes ?? 0);
      if (after.at[0] !== 1) {
        assert.ok(after.at[0] > 1);
        assert.deepEqual(example.firstProbe, { status: 'reordered', gets: 0, bytes: 0 });
      } else assert.equal(example.firstProbe, undefined);
    }
    rows.push(row);
  } catch {
    console.error('Check failed for case', number);
    process.exit(1);
  }
}
if (rows.length <= 4) {
  for (const { number, entries, checks } of rows) {
    console.log('Case', number, 'required entries', entries);
    for (const result of checks) console.log(JSON.stringify(result));
  }
} else {
  const counts = new Map();
  for (const r of rows) counts.set(r.repository, (counts.get(r.repository) ?? 0) + Number(r.entries > 0));
  const largest = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  const unique = new Map(rows.filter((r) => r.entries).map((r) => [r.key, r]));
  const gaps = rows.map((r) => r.checks[1]).filter((r) => r.wider);
  const missed = gaps.flatMap((r) => r.wider.at.filter((_, i) => r.at[i] === null));
  const widened = {
    searches: gaps.length, covered: gaps.filter((r) => r.wider.at.every(Boolean)).length,
    missingBefore: missed.length, missingAfter: missed.filter((p) => !p).length,
    additionalSearchBytes: sum(gaps.map((r) => r.wider), 'searchBytes'),
  };
  console.log(JSON.stringify({
    repositories: counts.size, images: new Set(cases.map(([, r]) => r.imageSha256)).size,
    all: totals(rows), widened, uniqueNonempty: totals([...unique.values()]), largest,
    others: totals(rows.filter((r) => r.repository !== largest)),
  }, null, 2));
}
