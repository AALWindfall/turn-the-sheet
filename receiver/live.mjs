// SPDX-License-Identifier: Apache-2.0
// Optional integration test. The explicitly supplied Knolo checkout runs code.
// Search-only receiver. No knolo_get, no replacement queries, no local fill.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deliverReviewed } from '../delivery.mjs';
import { reviewRules } from '../crosscheck.mjs';
import { simulatePaper } from '../recovery.mjs';
import { inspect, samplePins } from './inspect.mjs';

const file = path => fileURLToPath(new URL('../' + path, import.meta.url));
const read = path => readFile(file(path));
const initial = { maxHits: 1, maxExcerptBytes: 1199 };

async function run(tree, host, temp) {
  const from = path => import(pathToFileURL(resolve(tree, path)).href);
  const { preflight } = await from('examples/search-preflight/preflight.mjs');
  const { search } = await from('examples/search-preflight/hosts.mjs');
  const { runReceiptCli } = await from('packages/cli/bin/receipt.mjs');
  const { parseKnoloMcpConfig } = await from('packages/mcp/dist/index.js');
  const { citeReceiptBundle } = await from('packages/knolo-tools/dist/index.js');
  const core = await from('packages/core/dist/index.js');
  const image = await read('files.v5');
  const { sha256, stateRoot } = JSON.parse(await read('pin.json'));
  assert.equal(sha256, samplePins[0]);
  const mount = {
    id: 'slate', path: file('files.v5'), policyPath: file('policy.json'),
    agents: ['desk'], principal: 'box:reader', sha256, stateRoot,
  };
  const config = { agentId: 'desk', mounts: [mount], auditDir: join(temp, 'audit'), ...initial };

  // Recreate the page with fresh records. Compare coverage, not random receipt IDs.
  const one = JSON.parse(await read('receiver/review.json'));
  const baseline = await read('receipt-spots.json');
  const { report, evidence } = await preflight(config, baseline, { ...one, host });
  assert.equal(report.current.covered, false);
  assert.equal(report.retest.covered, true);
  assert.deepEqual(report.verifiedChanges, { request: {}, config: { maxExcerptBytes: 1200 } });
  const single = [];
  const { ruleDraft, draft } = await inspect([
    image, baseline, await read('receiver/current.json'), await read('receiver/retest.json'),
  ], { sample: true });
  // Exercise both exported drafts with fresh MCP searches, without a probe.
  for (const [request, cap, ok] of [[ruleDraft, 1199, false], [ruleDraft, 1200, true], [draft, 1200, false]]) {
    const { report: direct } = await preflight({ ...config, maxExcerptBytes: cap }, baseline, request);
    assert.equal(direct.current.covered, ok);
    assert.equal(direct.probe, undefined);
  }
  const captures = new Map();
  for (const [key, covered] of [['current', false], ['retest', true]]) {
    const check = async span => {
      const { hashes, comparisons } = await inspect([image, baseline, evidence[key]], { span });
      assert.equal('sha256-' + hashes[2], report[key].bundleSha256);
      return comparisons[0];
    };
    const { start, end } = one.need[0];
    const rule = await check({ entry: 1, start, end });
    assert.equal(rule.covered, covered);
    assert.equal((await check()).covered, false);
    single.push(rule.rows[0].overlap);
    captures.set(key, evidence[key]);
  }
  assert.deepEqual(single, [162, 163]);

  // A different application needs three rules from three fixed questions.
  const tasks = [];
  const changes = { ...initial };
  const notes = JSON.parse(await read('evidence.json'));
  const broad = 'sha256-a0ce8083cb703b4d0d0ac068ebe3ff11d6c9f8b4def664656c5ca8c75bff5b48';
  for (const [key, source, start, end, limit, bundleSha256] of [
    ['primary', 'study/tools-0.2.2.json', 1037, 1200, 2, broad],
    ['cross', 'receipt-cross.json', 996, 1218, 1, notes.cross.cite.bundleSha256],
    ['drift', 'receipt-drift.json', 1030, 1179, 1, notes.drift.cite.bundleSha256],
  ]) {
    const reviewed = await read(source);
    const { query, returned } = JSON.parse(reviewed).receipt;
    const { objectId } = returned[0];
    const range = { objectId, start, end, byRank: limit };
    const review = {
      host, mount: mount.id, bundleSha256, limit, need: [range],
      probe: { maxHits: limit, limit, maxExcerptBytes: 1600 },
    };
    const { report: r } = await preflight(config, reviewed, review);
    if (!r.current.covered) {
      assert.ok(r.retest?.covered);
      assert.deepEqual(r.verifiedChanges.request, {});
      for (const [name, n] of Object.entries(r.verifiedChanges.config)) {
        changes[name] = Math.max(changes[name], n);
      }
    }
    if (key === 'primary') {
      const hard = { ...review, need: [{ ...range, byRank: 1 }] };
      const { report: strict } = await preflight(config, reviewed, hard);
      assert.equal(strict.current.covered, false);
      assert.equal(strict.probe.ranges[0].status, 'too-late');
      assert.equal(strict.verifiedChanges, undefined);
    }
    tasks.push({ key, query, limit, reviewed, objectId, span: { entry: 1, start, end } });
  }
  assert.deepEqual(changes, { maxHits: 2, maxExcerptBytes: 1218 });

  // Test the combined configuration with new clients. No probe response
  // or old card text enters the application. Keep the fresh citations.
  const rounds = [];
  let paper, citations;
  const fence = String.fromCharCode(96).repeat(3);
  for (const settings of [initial, { ...changes, maxExcerptBytes: 1199 },
    { ...changes, maxExcerptBytes: 1200 }, { ...changes, maxExcerptBytes: 1217 }, changes]) {
    let excerptBytes = 0;
    const rules = [], held = [], refs = {};
    for (const { key, limit, query, objectId, reviewed, span } of tasks) {
      const auditDir = join(temp, rounds.length + '-' + key);
      const local = parseKnoloMcpConfig({ ...config, ...settings, auditDir });
      const result = await search(host, local, { query, imageIds: [mount.id], limit });
      assert.equal(result.receipts.length, 1);
      const id = result.receipts[0].receiptId;
      assert.match(id, /^qr_[0-9a-f]{24}$/);
      const note = await runReceiptCli([
        'export', id, '--audit-dir', auditDir, '--policy', mount.policyPath,
        '--principal', mount.principal, '--redact',
      ], { core, print() {} });
      const current = Buffer.from(JSON.stringify(note, null, 2) + '\n');
      const { report: checked, answer } = citeReceiptBundle(note, image, current);
      assert.ok(checked.redactedCaller && checked.decision === 'allow' && checked.receiptId === id);
      assert.equal(note.receipt.query, query);
      assert.equal(note.receipt.queryResult.plan.limit, Math.min(limit, settings.maxHits));
      const { comparisons: [entry] } = await inspect([image, reviewed, current], { span });
      assert.equal(entry.relation, 'differentId');
      const input = { image, reviewed, current, result, span, maxGets: 0 };
      const bytes = result.hits.reduce((n,hit) => n + Buffer.byteLength(hit.excerpt), 0);
      excerptBytes += bytes;
      if (!entry.covered) {
        await assert.rejects(deliverReviewed(input), { code: 'ERR_KNOLO_DELIVERY' });
        held.push([key, entry.rows[0].missing]);
        continue;
      }
      const { passages, report: delivered } = await deliverReviewed(input);
      assert.equal(delivered.searchBytes, bytes);
      assert.equal(delivered.gets, 0);
      assert.equal('sha256-' + delivered.searchSha256, answer.bundleSha256);
      assert.equal(delivered.deliveredBytes, span.end - span.start);
      const position = delivered.search.at[0];
      assert.ok(position > 0 && position <= limit);
      assert.equal(result.hits[position - 1].objectId, objectId);
      assert.equal(passages.length, 1);
      assert.equal(Buffer.byteLength(passages[0]), span.end - span.start);
      // A verified export cannot compensate for a changed response.
      if (key === 'primary' && settings === changes) {
        const altered = structuredClone(result);
        const hit = altered.hits[position - 1];
        hit.excerpt = hit.excerpt.slice(0, span.end - 1) + ' ' + hit.excerpt.slice(span.end);
        await assert.rejects(deliverReviewed({ ...input, result: altered }), { code: 'ERR_KNOLO_DELIVERY' });
      }
      rules.push('\nRule\n' + fence + 'json\n' + passages[0] + '\n' + fence);
      if (settings === changes) captures.set(key, current);
      refs[key] = { objectId, pack: answer.pack, bundleSha256: answer.bundleSha256 };
    }
    rounds.push({ ...settings, excerptBytes, held });
    if (held.length) continue;
    assert.equal(rules.length, 3);
    const parsed = reviewRules(...rules);
    const simulate = i => {
      const { evaluation: e } = simulatePaper(i, parsed, refs);
      return { decision: e.decision, revisit: e.revisit, compared: e.comparison !== null };
    };
    paper = { aligned: simulate(0), shifted: simulate(2), reversed: simulate(3) };
    citations = refs;
  }
  assert.deepEqual(rounds.map(r => r.held), [
    [['primary', 163], ['cross', 19]], [['primary', 1], ['cross', 19]],
    [['cross', 18]], [['cross', 1]], [],
  ]);
  assert.deepEqual(rounds.map(r => r.excerptBytes), [3597, 4796, 4800, 4853, 4856]);
  assert.ok(paper.aligned.compared && !paper.shifted.compared && paper.reversed.compared);
  assert.deepEqual(Object.values(paper).map(p => p.decision), ['punch', 'conflict', 'scan']);
  assert.deepEqual(paper.shifted.revisit, [{ cell: 1, site: 4 }]);
  const extraExcerptBytes = rounds.at(-1).excerptBytes - rounds[0].excerptBytes;
  const reportOut = {
    host, single, firstHitRequired: 'too-late', rounds, extraExcerptBytes,
    ruleBytes: tasks.reduce((n, t) => n + t.span.end - t.span.start, 0),
    gets: 0, paper, citations,
    ruleReceipts: { current: report.current.bundleSha256, retest: report.retest.bundleSha256 },
    scope: 'Each round counts three live searches, excluding calibration and protocol overhead. Simulated paper. A complete reversal still passes.',
  };
  assert.deepEqual([...captures.keys()], ['current', 'retest', 'primary', 'cross', 'drift']);
  return { reportOut, captures };
}

// Only the five caller-redacted searches of this public fixture. No host
// settings, worksheets, probe outputs or scratch audit directories.
async function save(path, { reportOut, captures }) {
  await mkdir(path, { mode: 0o700 });
  const write = (name, bytes) => writeFile(join(path, name + '.json'), bytes, { flag: 'wx', mode: 0o600 });
  for (const [key, bytes] of captures) await write(key, bytes);
  await write('report', JSON.stringify(reportOut, null, 2) + '\n');
}

const [tree, host = 'mcp', ...rest] = process.argv.slice(2);
const saving = rest.length === 2 && rest[0] === '--save' && rest[1].length > 0;
if (!tree || (rest.length && !saving) || !['mcp', 'ai-sdk', 'mastra', 'openai-agents'].includes(host)) {
  console.error('Usage: node receiver/live.mjs <trusted-built-knolo-checkout> [mcp|ai-sdk|mastra|openai-agents] [--save new-directory]');
  process.exitCode = 2;
} else {
  Object.assign(process.env, {
    OPENAI_AGENTS_DISABLE_TRACING: '1', MASTRA_TELEMETRY_DISABLED: 'true', DO_NOT_TRACK: '1',
  });
  const temp = await mkdtemp(join(tmpdir(), 'sheet-receiver-'));
  try {
    const tested = await run(tree, host, temp);
    if (saving) await save(rest[1], tested);
    console.log(JSON.stringify(tested.reportOut, null, 2));
  } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}
