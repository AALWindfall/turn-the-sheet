// SPDX-License-Identifier: Apache-2.0
// Place in study/ with both lockfiles installed. No publisher code or configuration.
// node study/replay-one.mjs <image.v5> <caller-redacted.json> [--question | --eql | --cap bytes [entry start end]]
import assert from 'node:assert/strict';
import { openKnowledgeImageV5, queryKnowledgeImageV5 } from '@knolo/core';
import { execFileSync } from 'node:child_process';
import { lstatSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { compareVerified, coverageVerified } from './host.mjs';

function read(file, mib) {
  const s = lstatSync(file);
  if (!s.isFile() || !s.size || s.size > mib * 1024 * 1024) throw Error();
  const bytes = readFileSync(file);
  if (bytes.length !== s.size) throw Error();
  return bytes;
}

async function run(dir) {
  const [pack, bundle, option, ...extra] = process.argv.slice(2);
  const capped = option === '--cap';
  if (capped) {
    if (![1, 4].includes(extra.length) || !extra.every((x) => /^(0|[1-9][0-9]*)$/.test(x))) throw Error();
  } else if (extra.length || ![undefined, '--question', '--eql'].includes(option)) throw Error();
  const [maxExcerptBytes = 1600, entry, start, end] = extra.map(Number);
  if (!Number.isSafeInteger(maxExcerptBytes) || maxExcerptBytes < 1 || maxExcerptBytes > 65536) throw Error();
  const span = extra.length === 4 ? { entry, start, end } : undefined;
  const image = read(pack, 32),
    source = read(bundle, 1);
  coverageVerified(image, source, source, span);
  const objects = new Map(
    openKnowledgeImageV5(image)
      .materialize()
      .objects.map((x) => [x.id, Buffer.from(x.bytes)])
  );
  const { pack: pin, receipt, principal, policy } = JSON.parse(source);
  const {
    imageId: id,
    query,
    queryResult: {
      plan: { limit },
    },
  } = receipt;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000) throw Error();
  // The optional check is deliberately narrow. Never turn a structured
  // query with filters or operators into a supposedly equivalent text query.
  const plan = receipt.queryResult.plan;
  const eql = option === '--eql';
  if (eql) {
    if (plan.textQuery || typeof plan.search !== 'string' || !/^[a-z0-9_]+$/.test(plan.search)) throw Error();
    const expected = 'FROM chunk SEARCH "' + plan.search.toUpperCase() + '" LIMIT ' + limit;
    if (query !== expected) throw Error();
    assert.deepEqual(queryKnowledgeImageV5(image, query), receipt.queryResult);
  }
  const path = join(dir, 'image.v5'),
    policyPath = join(dir, 'policy.json');
  writeFileSync(path, image, { flag: 'wx', mode: 0o600 });
  writeFileSync(policyPath, JSON.stringify(policy), { flag: 'wx', mode: 0o600 });
  const cli = fileURLToPath(new URL('bin/knolo.mjs', import.meta.resolve('@knolo/cli/package.json')));
  const env = { HOME: dir, USERPROFILE: dir, TMP: dir, TEMP: dir, TMPDIR: dir };
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  async function capture(version, text) {
    const base = new URL((version === '0.2.2' ? '../' : './') + 'node_modules/@knolo/tools/', import.meta.url);
    const pkg = JSON.parse(readFileSync(new URL('package.json', base)));
    if (pkg.version !== version) throw Error();
    const { KnoloOpenClawService } = await import(new URL(pkg.exports['.'].import, base));
    const auditDir = mkdtempSync(join(dir, 'audit-'));
    const service = await KnoloOpenClawService.create({
      mounts: [
        {
          id,
          path,
          policyPath,
          principal,
          agents: ['reader'],
          sha256: pin.byteSha256,
          stateRoot: pin.stateRoot,
        },
      ],
      maxHits: Math.max(8, limit),
      auditDir,
      maxExcerptBytes,
    });
    const { receipts, hits } = await service.search(
      { query: text, imageIds: [id], limit },
      { agentId: 'reader' }
    );
    const file = join(auditDir, 'out.json');
    const ref = pin.reference ? ['--pack-ref', pin.reference] : [];
    execFileSync(
      process.execPath,
      [
        cli,
        'receipt',
        'export',
        receipts[0].receiptId,
        '--audit-dir',
        auditDir,
        '--policy',
        policyPath,
        '--redact',
        '--out',
        file,
        ...ref,
      ],
      { cwd: dir, env, windowsHide: true, timeout: 45000, stdio: 'ignore' }
    );
    const raw = read(file, 1);
    const saved = JSON.parse(raw).receipt;
    if (saved.query !== text || saved.receiptId !== receipts[0].receiptId) throw Error();
    assert.deepEqual(
      saved.returned,
      hits.map(({ objectId, start, end }) => ({ objectId, start, end }))
    );
    for (const hit of hits) {
      const excerpt = objects.get(hit.objectId).subarray(hit.start, hit.end);
      assert.deepEqual(Buffer.from(hit.excerpt), excerpt);
    }
    return raw;
  }
  function coverage(raw, requirement) {
    const { covered, status, at, firstGap } = coverageVerified(image, source, raw, requirement);
    return { covered, status, at, firstGap };
  }
  function compare(a, b) {
    // The host verifies and cites both exports with the official in-process helper.
    const { status, changes, firstDifference, details } = compareVerified(image, a, b);
    const [x, y] = [a, b].map((raw) => JSON.parse(raw).receipt.returned);
    // Count each occurrence, so duplicate passages cannot hide a replacement.
    const ranges = (list) => list.map(({ objectId, start, end }) => JSON.stringify([objectId, start, end]));
    const left = ranges(x),
      right = ranges(y);
    const reorderedRanges =
      left.length === right.length &&
      left.some((entry, i) => entry !== right[i]) &&
      JSON.stringify(left.sort()) === JSON.stringify(right.sort());
    return {
      status,
      changes,
      firstDifference,
      firstObjectChanged: x[0]?.objectId !== y[0]?.objectId,
      reorderedRanges,
      details,
    };
  }
  const a = await capture('0.2.2', query),
    b = await capture('0.2.5', query);
  const result = {
    limit,
    excerptBytes: maxExcerptBytes,
    originalTo022: compare(source, a),
    originalTo025: compare(source, b),
    betweenVersions: compare(a, b),
    originalRanges: [coverage(a), coverage(b)],
  };
  if (span) result.requiredSpan = { ...span, againstOriginal: [coverage(a, span), coverage(b, span)] };
  if (eql) {
    const left = await capture('0.2.2', plan.search);
    const right = await capture('0.2.5', plan.search);
    const ids = (r) => r.queryResult.hits.map((hit) => hit.objectId);
    const sameIds = (raw) => isDeepStrictEqual(ids(JSON.parse(raw).receipt), ids(receipt));
    result.eql = {
      coreQueryResultMatched: true,
      originalEnd: receipt.returned[0]?.end,
      searchTermOnly: {
        sameOrderedObjectIds: [sameIds(left), sameIds(right)],
        originalTo022: compare(source, left),
        originalTo025: compare(source, right),
        betweenVersions: compare(left, right),
        originalRanges: [coverage(left), coverage(right)],
      },
    };
  }
  if (option === '--question') {
    // This is an intervention. The two within-version results have different queries.
    const c = await capture('0.2.2', query + '?'),
      d = await capture('0.2.5', query + '?');
    result.appendedQuestionMark = {
      betweenVersions: compare(c, d),
      within022: compare(a, c),
      within025: compare(b, d),
      originalRanges: [coverage(c), coverage(d)],
    };
  }
  console.log(JSON.stringify(result, null, 2));
}

let dir;
try {
  dir = mkdtempSync(join(tmpdir(), 'knolo-query-'));
  await run(dir);
} catch {
  console.error(
    'Replay failed. Check both lockfiles, the image and the redacted query. Use --question, --eql or --cap bytes [entry start end].'
  );
  process.exitCode = 2;
} finally {
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
