// SPDX-License-Identifier: Apache-2.0
// Compare the same local task set at actual, independently executed search limits.
import assert from 'node:assert/strict';
import { isUtf8 } from 'node:buffer';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const sha = (data) => createHash('sha256').update(data).digest('hex');
const json = (bytes) => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
const bounded = (n, max) => Number.isSafeInteger(n) && n >= 1 && n <= max;
const MiB = 1024 * 1024;

function file(path, max) {
  const st = lstatSync(path);
  assert.ok(st.isFile() && bounded(st.size, max));
  const bytes = readFileSync(path);
  assert.equal(bytes.length, st.size);
  return bytes;
}

function shape(value, fields) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  assert.ok(Object.keys(value).every((k) => fields.includes(k)));
}

// Inputs are explicit files. A plan cannot name paths or expand another plan.
function prepare(plan, objects) {
  shape(plan, [
    'version',
    'sha256',
    'stateRoot',
    'policySha256',
    'principal',
    'imageId',
    'maxExcerptBytes',
    'limits',
    'before',
    'after',
    'cases',
  ]);
  const { version, principal, imageId, maxExcerptBytes, limits, cases } = plan;
  assert.equal(version, 1);
  assert.ok(typeof principal === 'string' && principal.trim());
  assert.match(imageId, /^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/);
  assert.ok(bounded(maxExcerptBytes, 65536));
  assert.ok(Array.isArray(limits) && bounded(limits.length, 16));
  assert.ok(limits.every((v, i) => bounded(v, 1000) && (!i || v > limits[i - 1])));
  assert.ok(limits.includes(plan.before) && limits.includes(plan.after));
  assert.ok(Array.isArray(cases) && bounded(cases.length, 256));
  assert.equal(new Set(cases.map((c) => c.id)).size, cases.length);
  for (const task of cases) {
    shape(task, ['id', 'query', 'need']);
    assert.match(task.id, /^[A-Za-z0-9_-]{1,48}$/);
    assert.ok(typeof task.query === 'string' && task.query.trim() && Buffer.byteLength(task.query) <= 4096);
    assert.equal(task.query, task.query.normalize('NFKC').trim().replace(/\s+/gu, ' '));
    if (task.need === 'empty') continue;
    assert.ok(Array.isArray(task.need) && bounded(task.need.length, 64));
    for (const span of task.need) {
      shape(span, ['objectId', 'start', 'end', 'byRank']);
      const obj = objects.get(span.objectId);
      assert.ok(obj);
      if (span.byRank !== undefined) assert.ok(bounded(span.byRank, 1000));
      if (span.start === undefined && span.end === undefined) {
        span.start = 0;
        span.end = obj.length;
      }
      assert.ok(
        Number.isSafeInteger(span.start) &&
          span.start >= 0 &&
          bounded(span.end, obj.length) &&
          span.start < span.end
      );
      assert.ok(isUtf8(obj.subarray(span.start, span.end)));
    }
  }
}

// Requires explicit byte ranges, after prepare expands whole-object requirements.
export function assess(need, returned) {
  assert.ok(Array.isArray(returned));
  if (need === 'empty') {
    return { ok: !returned.length, issues: returned.length ? [{ reason: 'unexpected-hit' }] : [], ranks: [] };
  }
  assert.ok(Array.isArray(need) && need.length);
  const issues = [];
  const ranks = need.map(({ objectId, start, end, byRank }, i) => {
    assert.ok(Number.isSafeInteger(start) && start >= 0 && Number.isSafeInteger(end) && end > start);
    assert.ok(typeof objectId === 'string' && objectId && (byRank === undefined || bounded(byRank, 1000)));
    const index = returned.findIndex((r) => r.objectId === objectId);
    const hit = returned[index];
    if (hit)
      assert.ok(
        Number.isSafeInteger(hit.start) &&
          hit.start >= 0 &&
          Number.isSafeInteger(hit.end) &&
          hit.end >= hit.start
      );
    const overlap = hit ? Math.max(0, Math.min(end, hit.end) - Math.max(start, hit.start)) : 0;
    const missing = end - start - overlap;
    const late = hit && byRank !== undefined && index + 1 > byRank;
    if (!hit || missing || late) {
      issues.push({ item: i + 1, reason: !hit ? 'absent' : late ? 'late' : 'short', missing });
    }
    return hit ? index + 1 : null;
  });
  return { ok: !issues.length, issues, ranks };
}

// Cross only measured settings. A gain on B cannot make up for a loss on A.
export function cross(limits, runs) {
  const old = runs.before,
    next = runs.after;
  assert.equal(old.length, limits.length);
  assert.equal(next.length, limits.length);
  const sum = (rows) => rows.reduce((n, r) => n + r.bytes, 0);
  return limits.flatMap((before, i) =>
    limits.map((after, j) => {
      const a = old[i],
        b = next[j];
      assert.deepEqual(
        a.map((r) => [r.id, r.empty]),
        b.map((r) => [r.id, r.empty])
      );
      const kept = [],
        lost = [],
        gained = [],
        unmet = [];
      a.forEach((r, k) => {
        const group = r.ok ? (b[k].ok ? kept : lost) : b[k].ok ? gained : unmet;
        group.push(r.id);
      });
      // A no-hit control cannot be the only working baseline for a plan
      // that also asks for text. All-empty suites can test silence alone.
      const baseline = a.some((r) => r.empty !== true)
        ? a.some((r) => r.ok && !r.empty)
        : a.some((r) => r.ok);
      return {
        before,
        after,
        oldPass: kept.length + lost.length,
        newPass: kept.length + gained.length,
        oldBytes: sum(a),
        newBytes: sum(b),
        lost,
        gained,
        unmet,
        baseline,
        retains: baseline && lost.length === 0,
      };
    })
  );
}

function record(task, live, imageId) {
  const { result, now, current } = live;
  const { planRoot, resultRoot } = now.queryResult;
  assert.equal(result.version, 1);
  assert.equal(new Set(now.returned.map((r) => r.objectId)).size, now.returned.length);
  for (const row of [...result.hits, ...result.receipts]) {
    assert.equal(row.imageId, imageId);
    assert.equal(row.receiptId, now.receiptId);
    assert.equal(row.stateRoot, now.stateRoot);
    assert.equal(row.match, now.match);
    assert.equal(row.planRoot, planRoot);
    assert.equal(row.resultRoot, resultRoot);
  }
  return {
    id: task.id,
    empty: task.need === 'empty',
    ...assess(task.need, now.returned),
    hits: result.hits.length,
    bytes: result.hits.reduce((n, h) => n + Buffer.byteLength(h.excerpt), 0),
    match: now.match,
    planRoot,
    resultRoot,
    bundleSha256: 'sha256-' + sha(current),
  };
}

function save(folder, name, data) {
  writeFileSync(join(folder, name), data, { flag: 'wx', mode: 0o600 });
}

async function run(args) {
  assert.ok(args.length >= 3);
  const [imagePath, policyFile, planFile, ...flags] = args;
  let keep,
    replay,
    expected,
    strict = false;
  while (flags.length) {
    const flag = flags.shift();
    if (flag === '--require-all' && !strict) strict = true;
    else if (flag === '--keep' && !keep && !replay && flags[0] && !flags[0].startsWith('-'))
      keep = flags.shift();
    else if (flag === '--recheck' && !keep && !replay && flags[0] && !flags[0].startsWith('-')) {
      replay = flags.shift();
      expected = flags.shift();
      assert.match(expected, /^[a-f0-9]{64}$/i);
      expected = expected.toLowerCase();
    } else throw new Error('Invalid options');
  }
  const { openKnowledgeImageV5 } = await import('@knolo/core');
  const { Before, After, search, withReviewed } = await import('./live-readers.mjs');
  const raw = file(planFile, MiB),
    plan = json(raw);
  const image = file(imagePath, 32 * MiB),
    policy = file(policyFile, MiB);
  assert.equal(plan.sha256, sha(image));
  assert.equal(plan.policySha256, sha(policy));
  const contents = openKnowledgeImageV5(image).materialize();
  assert.equal(plan.stateRoot, contents.stateRoot);
  const objects = new Map(contents.objects.map((o) => [o.id, Buffer.from(o.bytes)]));
  prepare(plan, objects);
  const { limits, cases, imageId, principal, maxExcerptBytes } = plan;
  const note = {
    pack: { byteSha256: plan.sha256, stateRoot: plan.stateRoot },
    principal,
    policy: json(policy),
    receipt: { imageId },
  };
  if (keep) assert.equal(lstatSync(keep, { throwIfNoEntry: false }), undefined);
  let reviewed;
  if (replay) {
    // Only a digest received separately identifies the originally reviewed folder.
    assert.ok(lstatSync(replay).isDirectory());
    const saved = file(join(replay, 'report.json'), 64 * MiB);
    assert.equal(sha(saved), expected);
    reviewed = json(saved);
    assert.equal(reviewed.planSha256, sha(raw));
    assert.equal(reviewed.strict, strict);
  }
  const temp = mkdtempSync(join(tmpdir(), 'sheet-upgrade-'));
  const path = join(temp, 'pinned.v5'),
    policyPath = join(temp, 'policy.json');
  function original({ objectId, start, end }) {
    const bytes = objects.get(objectId);
    assert.ok(start === 0 && bounded(end, bytes.length));
    return bytes.subarray(start, end);
  }
  try {
    save(temp, 'pinned.v5', image);
    save(temp, 'policy.json', policy);
    const runs = [],
      measured = { before: [], after: [] };
    for (const [side, version, Service] of [
      ['before', '0.2.2', Before],
      ['after', '0.2.5', After],
    ]) {
      for (const limit of limits) {
        const rows = [];
        for (const [i, task] of cases.entries()) {
          const dir = mkdtempSync(join(temp, 'run-'));
          try {
            // search replays the redacted export, checks the citation's exact
            // file hash, and compares every returned excerpt to the image.
            const live = await search(
              dir,
              { path, policyPath, note, original },
              Service,
              maxExcerptBytes,
              limit,
              task.query
            );
            const row = record(task, live, imageId);
            if (keep || replay) row.file = side + '-' + limit + '-' + (i + 1) + '.json';
            if (keep) save(temp, row.file, live.current);
            if (replay) {
              // Never follow paths from a report. Read only numbered local files.
              const prior = reviewed.runs[runs.length].rows[i];
              assert.equal(prior.file, row.file);
              const input = file(join(replay, row.file), 16 * MiB);
              assert.equal(prior.bundleSha256, 'sha256-' + sha(input));
              await withReviewed(image, input, (_dir, checked) => {
                const past = checked.note;
                for (const key of ['pack', 'policy', 'principal']) assert.deepEqual(past[key], note[key]);
                assert.deepEqual(past.redacted, { caller: true });
                assert.equal(Object.hasOwn(past.receipt, 'caller'), false);
                for (const key of ['imageId', 'query', 'match', 'hitCount', 'queryResult', 'returned']) {
                  assert.deepEqual(past.receipt[key], live.now[key]);
                }
              });
              // Receipt IDs and timestamps change on each run. Keep the cited file hash.
              row.bundleSha256 = prior.bundleSha256;
              assert.deepEqual(row, prior);
            }
            rows.push(row);
          } finally {
            rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
          }
        }
        runs.push({ side, version, limit, rows });
        measured[side].push(rows);
      }
    }
    const matrix = cross(limits, measured);
    const sameBaseline = matrix.filter((p) => p.before === plan.before);
    const selected = sameBaseline.find((p) => p.after === plan.after);
    const firstRetaining = sameBaseline.find((p) => p.retains)?.after ?? null;
    const passes = (pair) => pair.retains && (!strict || pair.newPass === cases.length);
    const firstPassing = sameBaseline.find(passes)?.after ?? null;
    const report = {
      version: 1,
      planSha256: sha(raw),
      imageSha256: plan.sha256,
      maxExcerptBytes,
      limits,
      searches: cases.length * runs.length,
      selected,
      firstRetaining,
      strict,
      firstPassing,
      accepted: passes(selected),
      matrix,
      runs,
    };
    if (replay) assert.deepEqual(report, reviewed);
    let output = JSON.stringify(report, null, 2) + '\n';
    if (Buffer.byteLength(output) > 16 * MiB) output = JSON.stringify(report) + '\n';
    if (keep) {
      assert.ok(Buffer.byteLength(output) <= 64 * MiB);
      // Do not publish a partial run if a later query fails. A failed copy
      // may leave files on disk. Write the completion record last.
      mkdirSync(keep, { mode: 0o700 });
      for (const { rows } of runs) {
        for (const row of rows) save(keep, row.file, readFileSync(join(temp, row.file)));
      }
      save(keep, 'report.json', output);
      console.error('report.json SHA-256 ' + sha(output));
    }
    if (replay) console.error('Rechecked all ' + report.searches + ' saved receipts against fresh searches.');
    process.stdout.write(output);
    return report.accepted ? 0 : 1;
  } finally {
    rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    process.exitCode = await run(process.argv.slice(2));
  } catch {
    // An error from an adapter or a parser can contain private text or paths.
    console.error(
      'Stopped. Check both installs, the plan, input pins, the directory and any saved report digest.'
    );
    console.error(
      'Usage: node read-window.mjs IMAGE POLICY PLAN [--require-all] [--keep NEW_DIR | --recheck DIR REPORT_SHA256]'
    );
    process.exitCode = 2;
  }
}
