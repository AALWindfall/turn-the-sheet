// SPDX-License-Identifier: Apache-2.0
// Shared by the native reader and the browser worker. These functions have
// no knowledge of the filesystem, UI or receipts from earlier runs.
const utf8 = new TextEncoder();
export const lengthOf = (s) => utf8.encode(s).length;
export const bounded = (n, max) => Number.isSafeInteger(n) && n >= 1 && n <= max;
export function check(value) {
  if (!value) throw new Error('Invalid plan, excerpt or search result.');
}
export function json(bytes) {
  return JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(bytes));
}
export function isUtf8(bytes) {
  try {
    new TextDecoder('utf8', { fatal: true, ignoreBOM: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

export function shape(value, fields) {
  check(value && typeof value === 'object' && !Array.isArray(value));
  check(Object.keys(value).every((k) => fields.includes(k)));
}

// Inputs are explicit files. A plan cannot name paths or expand another plan.
export function prepare(plan, objects, hint = () => {}) {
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
  check(version === 1);
  check(typeof principal === 'string' && principal.trim());
  check(typeof imageId === 'string' && /^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(imageId));
  check(bounded(maxExcerptBytes, 65536));
  check(Array.isArray(limits) && bounded(limits.length, 16));
  check(limits.every((v, i) => bounded(v, 1000) && (!i || v > limits[i - 1])));
  check(limits.includes(plan.before) && limits.includes(plan.after));
  check(Array.isArray(cases) && bounded(cases.length, 256));
  check(new Set(cases.map((c) => c.id)).size === cases.length);
  for (const [i, task] of cases.entries()) {
    const label = 'Case ' + (i + 1) + '. ';
    hint(label + 'Check the ID and query. Use NFKC text, single spaces and plain punctuation such as ? instead of ？.');
    shape(task, ['id', 'query', 'need']);
    check(typeof task.id === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(task.id));
    check(typeof task.query === 'string' && task.query.trim() && lengthOf(task.query) <= 4096);
    check(task.query === task.query.normalize('NFKC').trim().replace(/\s+/gu, ' '));
    hint(label + 'Use a passage list or the word empty.');
    if (task.need === 'empty') continue;
    check(Array.isArray(task.need) && bounded(task.need.length, 64));
    for (const [j, span] of task.need.entries()) {
      const item = label + 'Passage ' + (j + 1) + '. ';
      hint(item + 'Expected an object ID, an optional complete byte range and an optional byRank.');
      shape(span, ['objectId', 'start', 'end', 'byRank']);
      const obj = objects.get(span.objectId);
      hint(item + 'Unknown object ID. Use pin-passages.mjs to locate the exact text in this image.');
      check(obj);
      hint(item + 'Check byRank and the start and exclusive end. Use UTF-8 byte boundaries.');
      if (span.byRank !== undefined) check(bounded(span.byRank, 1000));
      if (span.start === undefined && span.end === undefined) {
        span.start = 0;
        span.end = obj.length;
      }
      check(
        Number.isSafeInteger(span.start) &&
          span.start >= 0 &&
          bounded(span.end, obj.length) &&
          span.start < span.end
      );
      check(isUtf8(obj.subarray(span.start, span.end)));
    }
  }
}

// Requires explicit byte ranges, after prepare expands whole-object requirements.
export function assess(need, returned) {
  check(Array.isArray(returned));
  if (need === 'empty') {
    return { ok: !returned.length, issues: returned.length ? [{ reason: 'unexpected-hit' }] : [], ranks: [] };
  }
  check(Array.isArray(need) && need.length);
  const issues = [];
  const ranks = need.map(({ objectId, start, end, byRank }, i) => {
    check(Number.isSafeInteger(start) && start >= 0 && Number.isSafeInteger(end) && end > start);
    check(typeof objectId === 'string' && objectId && (byRank === undefined || bounded(byRank, 1000)));
    const index = returned.findIndex((r) => r.objectId === objectId);
    const hit = returned[index];
    if (hit)
      check(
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
  check(old.length === limits.length);
  check(next.length === limits.length);
  const sum = (rows) => rows.reduce((n, r) => n + r.bytes, 0);
  return limits.flatMap((before, i) =>
    limits.map((after, j) => {
      const a = old[i],
        b = next[j];
      check(a.length === b.length && a.every((r, k) => r.id === b[k].id && r.empty === b[k].empty));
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

export function record(task, live, imageId, sha) {
  const { result, now, current } = live;
  const { planRoot, resultRoot } = now.queryResult;
  check(result.version === 1 && result.receipts.length === 1);
  check(now.query === task.query && now.imageId === imageId && now.hitCount === now.returned.length);
  check(now.authorization.decision === 'allow' && now.authorization.action === 'query');
  check(now.queryResult.hits.length === now.returned.length &&
    now.authorization.allowedHits.length === now.returned.length && result.hits.length === now.returned.length);
  check(now.returned.every(({ objectId, start, end }, i) => {
    const hit = result.hits[i];
    return hit.objectId === objectId && hit.start === start && hit.end === end &&
      now.queryResult.hits[i].objectId === objectId && now.authorization.allowedHits[i].objectId === objectId;
  }));
  if (task.need === 'empty' && !now.returned.length) check(now.queryResult.plan.textQuery?.terms?.length);
  check(new Set(now.returned.map((r) => r.objectId)).size === now.returned.length);
  for (const row of [...result.hits, ...result.receipts]) {
    check(row.imageId === imageId);
    check(row.receiptId === now.receiptId);
    check(row.stateRoot === now.stateRoot);
    check(row.match === now.match);
    check(row.planRoot === planRoot);
    check(row.resultRoot === resultRoot);
  }
  return {
    id: task.id,
    empty: task.need === 'empty',
    ...assess(task.need, now.returned),
    hits: result.hits.length,
    bytes: result.hits.reduce((n, h) => n + lengthOf(h.excerpt), 0),
    match: now.match,
    planRoot,
    resultRoot,
    bundleSha256: 'sha256-' + sha(current),
  };
}

export function finish(plan, planSha256, strict, runs) {
  const { limits, cases, maxExcerptBytes } = plan;
  const measured = { before: [], after: [] };
  check(runs.length === 2 * limits.length);
  for (const [i, run] of runs.entries()) {
    const old = i < limits.length;
    check(run.side === (old ? 'before' : 'after') && run.version === (old ? '0.2.2' : '0.2.5'));
    check(run.limit === limits[i % limits.length] && run.rows.length === cases.length);
    check(run.rows.every((r, j) => r.id === cases[j].id && r.empty === (cases[j].need === 'empty')));
    measured[run.side].push(run.rows);
  }
  const matrix = cross(limits, measured);
  const sameBaseline = matrix.filter((p) => p.before === plan.before);
  const selected = sameBaseline.find((p) => p.after === plan.after);
  const firstRetaining = sameBaseline.find((p) => p.retains)?.after ?? null;
  const passes = (pair) => pair.retains && (!strict || pair.newPass === cases.length);
  const firstPassing = sameBaseline.find(passes)?.after ?? null;
  const report = {
    version: 1,
    planSha256,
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
  return report;
}
