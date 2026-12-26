// SPDX-License-Identifier: Apache-2.0
// Live single-mount examples. The portable adapter is in delivery.mjs.
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deliverReviewed } from './delivery.mjs';
import { reviewRules, reviewReferences } from './crosscheck.mjs';
import { simulatePaper } from './recovery.mjs';

function write(path, data) {
  writeFileSync(path, JSON.stringify(data), { flag: 'wx', mode: 0o600 });
}

// The trusted reference defines the allowed mount and the required intervals.
// The client supplies the actual queries. The server enforces read permissions.
async function runJobs({ session, program, scratch, runCLI, checkedReceipt, snapshot }, pack, jobs, cap, useOriginal = false) {
  const dir = mkdtempSync(join(scratch, 'delivery-'));
  const path = join(dir, 'pack.v5'), policyPath = join(dir, 'policy.json');
  const config = join(dir, 'config.json'), auditDir = join(dir, 'audit');
  const image = snapshot(pack, path, 32 * 1024 * 1024);
  const inputs = jobs.map(({ file, query, span, expected }, i) => {
    const source = join(dir, 'required-' + i + '.json');
    const reviewed = snapshot(file, source, 1024 * 1024);
    const { verify, cite } = checkedReceipt(source, path);
    const note = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(reviewed));
    assert.equal(verify.type, 'openclaw-knolo-query-v1');
    assert.ok(note.receipt.returned.length > 0);
    if (expected) {
      assert.deepEqual(verify, expected.verify);
      assert.deepEqual(cite, expected.cite);
      assert.equal(note.receipt.query, expected.query);
      assert.equal(note.receipt.returned[0].objectId, expected.objectId);
    }
    if (query === undefined) assert.ok(note.receipt.queryResult.plan.textQuery);
    return { reviewed, note, query: query ?? note.receipt.query, span };
  });
  const { principal, policy, pack: pin, receipt: { imageId, stateRoot } } = inputs[0].note;
  const mount = { id: imageId, path, policyPath, principal, agents: ['reader'], sha256: pin.byteSha256, stateRoot };
  write(policyPath, policy);
  mkdirSync(auditDir, { mode: 0o700 });
  const limit = useOriginal ? inputs[0].note.receipt.queryResult.plan.limit : 1;
  assert.ok(Number.isSafeInteger(limit) && limit >= 1 && limit <= 1000);
  write(config, { agentId: 'reader', auditDir, maxHits: limit, maxExcerptBytes: cap, mounts: [mount] });

  const outputs = [];
  let searches = 0, gets = 0;
  await session(config, async (call) => {
    const { results } = await call('knolo_verify', { imageId });
    assert.equal(results.length, 1);
    assert.ok(results[0].valid && results[0].byteSha256 === pin.byteSha256 && results[0].stateRoot === stateRoot);
    for (const { reviewed, query, span } of inputs) {
      searches++;
      const result = await call('knolo_search', { query, imageIds: [imageId], limit });
      assert.equal(result.receipts.length, 1);
      const rid = result.receipts[0].receiptId;
      assert.match(rid, /^qr_[0-9a-f]{24}$/);
      const ref = pin.reference === undefined ? [] : ['--pack-ref', pin.reference];
      const capture = (name) => {
        const dest = join(dir, name + '-' + outputs.length + '.json');
        runCLI(['receipt', 'export', rid, '--config', config, '--redact', '--out', dest, ...ref]);
        return { dest, bytes: readFileSync(dest) };
      };
      const { dest, bytes: current } = capture('before');
      const { verify, cite } = checkedReceipt(dest, path);
      assert.equal(verify.receiptId, rid);
      const live = JSON.parse(current).receipt;
      assert.equal(live.query, query);
      assert.equal(live.queryResult.plan.limit, limit);
      const { passages, report } = await deliverReviewed({
        image, reviewed, current, result, span,
        // Eight ordinary 1,600-byte excerpts can need up to 56 short reads.
        maxGets: cap === 256 ? 64 : 32,
        get: (args) => {
          gets++;
          return call('knolo_get', args);
        },
      });
      // The search export still ends in exactly the same place after all gets.
      assert.deepEqual(capture('after').bytes, current);
      assert.equal(cite.bundleSha256, 'sha256-' + report.searchSha256);
      outputs.push({ passages, report, result });
    }
  }, program);
  assert.equal(searches, jobs.length);
  assert.equal(gets, outputs.reduce((total, job) => total + job.report.gets, 0));
  return { outputs, searches, gets, limit };
}

export async function onAnotherPack(host, [image, file, ...numbers], useOriginal) {
  assert.ok([0, 3].includes(numbers.length) && numbers.every((n) => /^(0|[1-9][0-9]*)$/.test(n)));
  const [entry, start, end] = numbers.map(Number);
  const span = numbers.length ? { entry, start, end } : undefined;
  const cap = useOriginal ? 1600 : 256;
  const { outputs: [{ report }], limit, searches } = await runJobs(host, image, [{ file, span }], cap, useOriginal);
  return { limit, excerptBytes: cap, searches, report, searchExportUnchanged: true };
}

// Exact JSON lines in this edition. These offsets belong to the host, never
// to the search results. Changing the guide requires a new review.
const rules = [
  ['spots', 1037, 1200, 'paired observation'],
  ['cross', 996, 1218, 'independent crosscheck'],
  ['drift', 1030, 1179, 'Braille direction check one cell offset and one dot error'],
];

export async function onWorksheet(host, evidence) {
  const jobs = rules.map(([key, start, end, query]) => {
    const filename = 'receipt-' + key + '.json';
    assert.equal(evidence[key].filename, filename);
    return { file: join(host.root, filename), query, span: { entry: 1, start, end }, expected: evidence[key] };
  });
  const { outputs: results, searches, gets } = await runJobs(host, join(host.root, 'files.v5'), jobs, 1199);
  const fence = String.fromCharCode(96).repeat(3);
  // Reuse the normal schema checks. The only data between the fences is
  // the returned byte interval, assembled from live search and get responses.
  const ruleBlocks = results.map(({ passages }) => {
    assert.equal(passages.length, 1);
    return '\nRule\n' + fence + 'json\n' + passages[0] + '\n' + fence;
  });
  const checked = reviewRules(...ruleBlocks);
  const refs = reviewReferences(evidence);
  const simulate = (i) => {
    const { marks, evaluation: { decision, findings, revisit, comparison } } = simulatePaper(i, checked, refs);
    return { marks, decision, findings, revisit, frontReleased: comparison !== null };
  };
  const paper = { aligned: simulate(0), shifted: simulate(2), reversed: simulate(3) };
  const actions = results.map(({ report, result }, i) => {
    const key = rules[i][0], hit = result.hits[0];
    const received = Object.values(evidence).find((x) => x.objectId === hit.objectId).title;
    return { needed: evidence[key].title, received, ...report };
  });
  // Expectations are checked only after retrieval and the application's decisions.
  assert.equal(results[0].passages[0].at(-1), '}');
  assert.equal(results[2].result.hits[0].objectId, evidence.offset.objectId);
  assert.deepEqual(actions.map((r) => r.fetchedBytes), [1, 19, 149]);
  assert.deepEqual(actions.map((r) => r.search.firstGap.reason), ['short-range', 'short-range', 'missing-object']);
  assert.ok(paper.aligned.frontReleased && !paper.shifted.frontReleased && paper.reversed.frontReleased);
  assert.deepEqual(paper.shifted.revisit, [{ cell: 1, site: 4 }]);
  const sum = (name) => actions.reduce((total, r) => total + r[name], 0);
  return {
    searches, extraSearches: searches - jobs.length, gets,
    reusedBytes: sum('reusedBytes'), fetchedBytes: sum('fetchedBytes'), deliveredBytes: sum('deliveredBytes'),
    searchExportsUnchanged: true, paper, actions,
  };
}
