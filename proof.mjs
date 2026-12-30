// SPDX-License-Identifier: Apache-2.0
// Local MCP client. The only publisher input is the named guide. No Hub or host configuration.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname, resolve, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  realpathSync,
  copyFileSync,
  statSync,
  lstatSync,
} from 'node:fs';
import { check, layouts, textRow, transform, describe, RowError, parseRow } from './slate.mjs';
import { openKnowledgeImageV5 } from '@knolo/core';
import { readReport, cardKeys } from './report.mjs';
import {
  readRule,
  askSites,
  inspectSites,
  spotReport,
  spotReference,
  replaySpots,
  spotFormat,
} from './spots.mjs';
import {
  reviewRules,
  reviewReferences,
  compileReview,
  openReview,
  acceptReply,
  makeReply,
  replayReview,
  reviewFormat,
} from './crosscheck.mjs';
import { readerHTML } from './reader.mjs';
import { queryKeys, readExchange, writeExchange } from './transfer.mjs';
import { compareReads } from './receipt-diff.mjs';
import { checkBaseline } from './baseline.mjs';
import { checkCoverage } from './coverage.mjs';
import { explainPartial } from './notice.mjs';
import { consumerQuestions, compareReaders, describeExample, runRoute, readerProgram } from './study/readers.mjs';
import { cardTexts, recordedGet } from './recovery.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const cli = fileURLToPath(new URL('bin/knolo.mjs', import.meta.resolve('@knolo/cli/package.json')));
const box = fileURLToPath(new URL('../bin/knolo-box.mjs', import.meta.resolve('@knolo/box')));
const mcp = fileURLToPath(new URL('../bin/knolo-mcp.mjs', import.meta.resolve('@knolo/mcp')));
const digest = (data) => createHash('sha256').update(data).digest('hex');
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const write = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
const guide = readFileSync(join(root, 'field-guide.md'), 'utf8').replace(/\r\n/g, '\n');
const sections = guide.trim().split(/\n+(?=# )/u);
const topics = [
  ['order', 'scan or punch log'],
  ['offset', 'equal totals displaced mark'],
  ['test', 'calibration strip'],
  ['symmetry', 'symmetry method'],
  ['unicode', 'bottom pair Unicode'],
  ['blank', 'blank advances width'],
  ['spots', 'paired observation'],
  ['cross', 'independent crosscheck'],
  ['drift', 'counting drift'],
];
assert.equal(sections.length, topics.length);
const isolation = realpathSync(tmpdir());
const scratch = mkdtempSync(join(isolation, 'turn-sheet-'));
const env = {
  HOME: scratch,
  USERPROFILE: scratch,
  TMP: scratch,
  TEMP: scratch,
  TMPDIR: scratch,
  XDG_CONFIG_HOME: scratch,
  XDG_CACHE_HOME: scratch,
  APPDATA: scratch,
  LOCALAPPDATA: scratch,
};
for (const key of ['SystemRoot', 'WINDIR', 'SystemDrive', 'LANG', 'LC_ALL', 'PATH']) {
  if (process.env[key]) env[key] = process.env[key];
}
const options = { cwd: scratch, env, windowsHide: true };
function run(bin, args) {
  const r = spawnSync(process.execPath, [bin, ...args], {
    ...options,
    encoding: 'utf8',
    timeout: 45000,
    maxBuffer: 4_000_000,
  });
  if (r.error) throw r.error;
  if (r.status !== 0)
    throw new Error(
      basename(bin) + ' ' + args.slice(0, 2).join(' ') + ' failed. ' + (r.stderr || r.stdout).slice(0, 800)
    );
  return r.stdout.trim();
}
function build(out) {
  const docs = join(scratch, 'cards'),
    output = join(scratch, 'build');
  const cfg = join(scratch, 'build.json');
  mkdirSync(docs);
  writeFileSync(join(docs, 'field-guide.md'), guide, { flag: 'wx' });
  write(cfg, {
    grokHome: join(scratch, 'unused'),
    output,
    agentId: 'publisher',
    autoRebuild: false,
    scopes: {
      files: { roots: [docs] },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  });
  run(box, ['build', '--config', cfg]);
  const pins = read(join(output, 'pins.json'));
  assert.deepEqual(Object.keys(pins.scopes), ['files']);
  assert.deepEqual(pins.skipped, []);
  // The upstream export report includes the local path. Only ship the checked image.
  const exported = join(scratch, 'exported');
  run(box, ['export', '--scope', 'files', '--config', cfg, '--out', exported, '--license', 'Apache-2.0']);
  const report = read(join(exported, 'export-report.json'));
  assert.ok(report.ok && !report.findings.length && !report.overrides.length);
  assert.equal(report.images.length, 1);
  assert.equal(report.images[0].chunks, topics.length);
  const pack = join(out, 'files.v5');
  copyFileSync(join(exported, 'files.v5'), pack);
  run(cli, ['verify', pack]);
  copyFileSync(join(output, 'policy.json'), join(out, 'policy.json'));
  const { sha256, stateRoot } = pins.scopes.files;
  assert.equal(digest(readFileSync(pack)), sha256);
  const pin = { sha256, stateRoot, guideSha256: digest(guide) };
  write(join(out, 'pin.json'), pin);
  return pin;
}
async function session(cfg, body, program = mcp) {
  const child = spawn(process.execPath, [program, '--config', cfg], {
    ...options,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const exit = once(child, 'close');
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]();
  let notes = '',
    id = 0;
  child.stderr.on('data', (s) => {
    notes = (notes + s).slice(-1024);
  });
  const send = (msg) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');
  async function request(method, params) {
    const next = ++id;
    send({ id: next, method, params });
    for (;;) {
      const line = await lines.next();
      if (line.done) throw new Error('MCP closed. ' + notes);
      const msg = JSON.parse(line.value);
      if (msg.id !== next) continue;
      if (msg.error || msg.result?.isError)
        throw new Error('MCP ' + method + ' ' + JSON.stringify(msg.error ?? msg.result.content).slice(0, 480));
      return msg.result;
    }
  }
  const call = async (name, args = {}) => {
    const reply = await request('tools/call', { name, arguments: args });
    assert.ok(reply.content.length === 1 && reply.content[0].type === 'text');
    assert.deepEqual(JSON.parse(reply.content[0].text), reply.structuredContent);
    return reply.structuredContent;
  };
  const watchdog = setTimeout(() => child.kill(), 240000);
  try {
    const init = await request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'sheet-reader', version: read(join(root, 'package.json')).version },
    });
    assert.equal(init.serverInfo.name, 'knolo');
    send({ method: 'notifications/initialized' });
    const names = (await request('tools/list', {})).tools.map((v) => v.name);
    for (const n of ['knolo_status', 'knolo_verify', 'knolo_search', 'knolo_get']) assert.ok(names.includes(n));
    return await body(call);
  } finally {
    clearTimeout(watchdog);
    child.stdin.end();
    const stop = setTimeout(() => child.kill(), 1500);
    try {
      await exit;
    } finally {
      clearTimeout(stop);
    }
  }
}
// A probe is data, never executable text. It is read only from the exact expected guide section.
function probe(section) {
  const fence = String.fromCharCode(96).repeat(3);
  const p = JSON.parse(section.split('Probe\n' + fence + 'json\n')[1].split('\n' + fence)[0]);
  if (p.drift) {
    const rules = reviewRules(sections[6], sections[7], section);
    const plan = compileReview(parseRow(p.back, p.dots), p.dots, rules);
    assert.equal(plan.initial, p.expect);
    const row = parseRow(p.strictBack, p.dots);
    const plain = compileReview(row, p.dots, rules);
    const strict = compileReview(row, p.dots, rules, true);
    assert.deepEqual(plain.question.pairs, strict.question.pairs);
    assert.deepEqual(strict.question.guards, [{ cell: 3, site: 4 }]);
    const standard = plain.assess(p.raw.slice(0, 4)).decision;
    const stronger = strict.assess(p.raw);
    assert.equal(standard, 'punch');
    assert.equal(stronger.reason, 'guard');
    return { outcome: plan.initial, standard, strict: stronger.decision };
  }
  if (p.pairs) {
    const rules = reviewRules(sections[topics.findIndex(([k]) => k === 'spots')], section);
    const test = compileReview(parseRow(p.back, p.dots), p.dots, rules);
    assert.deepEqual(
      test.question.pairs.map((x) => [x.left, x.right, x.site]),
      p.pairs
    );
    const decisions = {};
    for (const [marks, expected] of Object.entries(p.raw)) {
      const actual = test.assess(marks);
      assert.equal(actual.decision, expected);
      decisions[marks] = actual.decision;
    }
    return { outcome: 'crosscheck', pairs: test.question.pairs, decisions };
  }
  if (p.pair) {
    const rule = readRule(section);
    const input = { back: p.back, dots: p.dots };
    const { pair } = askSites(input, rule);
    assert.deepEqual([pair.left, pair.right, pair.site], p.pair);
    const decisions = {};
    for (const [marks, expected] of Object.entries(p.raw)) {
      const next = inspectSites({ ...input, observation: { ...pair, marks } }, rule);
      assert.equal(next.decision, expected);
      decisions[marks] = next.decision;
    }
    return { outcome: 'ask', pair, decisions };
  }
  if (p.error) {
    assert.throws(
      () => check(p),
      (e) => e instanceof RowError && e.code === p.error
    );
    return { error: p.error };
  }
  const summary = describe(p),
    first = summary.interpretations[0];
  assert.equal(summary.outcome, p.expect);
  if (p.outcomes)
    assert.deepEqual(
      summary.interpretations.map((x) => (x.match ? 'match' : 'different')),
      p.outcomes
    );
  if (p.fits) assert.deepEqual(first.compatibleLayouts, p.fits);
  if (p.variants)
    assert.deepEqual(
      layouts.map((k) => textRow(transform(check(p).read, k))),
      p.variants
    );
  if (p.frontResult) assert.equal(first.reconstructedFront, p.frontResult);
  for (const k of ['missing', 'extra']) if (k in p) assert.equal(first[k], p[k]);
  return {
    outcome: summary.outcome,
    fronts: summary.interpretations.map((x) => x.reconstructedFront),
    changes: summary.interpretations.map((x) => [x.missing, x.extra]),
    compatible: first.compatibleLayouts,
  };
}
function checkedReceipt(path, pack) {
  const verify = JSON.parse(run(cli, ['receipt', 'verify', path, '--pack', pack]));
  const cite = JSON.parse(run(cli, ['receipt', 'cite', path, '--pack', pack]));
  assert.equal(verify.ok, true);
  assert.equal(verify.integrity, 'record-and-replay');
  assert.equal(verify.decision, 'allow');
  assert.equal(verify.redactedCaller, true);
  assert.equal(cite.bundleSha256, 'sha256-' + digest(readFileSync(path)));
  return { verify, cite };
}
function mountConfig(folder, pin, dest, maxHits) {
  const cfg = join(dest, 'knolo-mcp.json'),
    auditDir = join(dest, 'audit');
  mkdirSync(dest, { mode: 0o700 });
  mkdirSync(auditDir, { mode: 0o700 });
  write(cfg, {
    agentId: 'reader',
    auditDir,
    maxHits,
    mounts: [
      {
        id: 'slate',
        path: join(folder, 'files.v5'),
        sha256: pin.sha256,
        stateRoot: pin.stateRoot,
        policyPath: join(folder, 'policy.json'),
        agents: ['reader'],
        principal: 'box:reader',
      },
    ],
  });
  return cfg;
}
// Pin the public identity independently of pin.json. A replacement image, even if
// perfectly valid in isolation, is not the edition used by these observations.
const release = {
  sha256: '9bd0f6c0649229f1d5f5b2b4e94ab12b4403ac86dfca3c0ae084fafc3a9e80c8',
  stateRoot: 'sha256-20588febb4d54f7d98ae1150f56d8033a2185e59895cf1ebfe2e99117e1ab8f2',
};
function bindEdition(pin) {
  assert.equal(pin.sha256, release.sha256, 'Different guide edition');
  assert.equal(pin.stateRoot, release.stateRoot, 'Different guide state');
}

// Reuse the same search, get, export, verify and cite path for the publisher
// and a live receiving host. The private row never enters this function.
async function retrieve(call, pin, pack, cfg, out, i) {
  const [key, query] = topics[i];
  const a = await call('knolo_search', { query, imageIds: ['slate'], limit: 1 });
  assert.equal(a.hits.length, 1, query);
  const { imageId, objectId, stateRoot } = a.hits[0],
    receipt = a.receipts[0];
  assert.equal(imageId, 'slate');
  assert.equal(stateRoot, pin.stateRoot);
  const doc = await call('knolo_get', { imageId, objectId, stateRoot });
  assert.equal(doc.start, 0);
  assert.equal(doc.end, Buffer.byteLength(doc.content));
  assert.equal(doc.stateRoot, pin.stateRoot);
  const body = doc.content.slice(doc.content.indexOf('\n\n') + 2).trim();
  assert.equal(body, sections[i], query);
  const title = body.split('\n')[0].slice(2);
  const filename = 'receipt-' + key + '.json',
    path = join(out, filename);
  assert.match(receipt.receiptId, /^qr_[a-f0-9]+$/);
  run(cli, ['receipt', 'export', receipt.receiptId, '--config', cfg, '--out', path, '--redact']);
  const { verify, cite } = checkedReceipt(path, pack);
  const note = read(path);
  const bytes = readFileSync(pack);
  assert.equal(digest(bytes), pin.sha256);
  assert.deepEqual(note.policy, read(join(dirname(pack), 'policy.json')));
  assert.deepEqual(note.pack, { byteSha256: pin.sha256, stateRoot: pin.stateRoot });
  assert.equal(verify.receiptId, receipt.receiptId);
  assert.equal(verify.principal, 'box:reader');
  const bound = bind(note, openKnowledgeImageV5(bytes).materialize().objects, i);
  assert.equal(bound.objectId, objectId);
  assert.equal(bound.title, title);
  return { body, record: { query, title, objectId, filename, verify, cite, result: bound.result } };
}

async function liveCards(pin, evidence, keys, directory) {
  bindEdition(pin);
  const dest = join(scratch, directory);
  const cfg = mountConfig(root, pin, dest);
  return session(cfg, async (call) => {
    const check = await call('knolo_verify', { imageId: 'slate' });
    assert.equal(check.results[0].valid, true);
    assert.equal(check.results[0].stateRoot, pin.stateRoot);
    const items = {};
    for (const key of keys) {
      const i = topics.findIndex(([name]) => name === key);
      const result = await retrieve(call, pin, join(root, 'files.v5'), cfg, dest, i);
      for (const name of ['query', 'objectId', 'title', 'result'])
        assert.deepEqual(result.record[name], evidence[key][name]);
      items[key] = result;
    }
    return items;
  });
}
async function liveSpots(pin, evidence) {
  const {
    spots: { body, record },
  } = await liveCards(pin, evidence, ['spots'], 'observation');
  return { rule: readRule(body), reference: spotReference(evidence.spots), live: record };
}

async function liveReview(pin, evidence) {
  // The input and the answer file are absent from this call. Only the three
  // fixed queries in topics can reach the mounted image.
  const queries = queryKeys;
  const cards = await liveCards(pin, evidence, queries, 'crosscheck');
  const live = {};
  for (const key of queries) {
    const { query, objectId, verify, cite } = cards[key].record;
    live[key] = { query, objectId, verify, cite };
  }
  return {
    rules: reviewRules(...queries.map((k) => cards[k].body)),
    references: reviewReferences(evidence),
    live,
  };
}

// Keep the three redacted search receipts separate from every private file.
// liveReview has already run the CLI and checked the returned objects.
function exportQueries(folder, live) {
  if (!folder) return;
  const entries = readExchange(join(scratch, 'crosscheck'), root, false);
  for (const key of queryKeys) {
    const { bytes, note } = entries[key];
    assert.equal('sha256-' + digest(bytes), live[key].cite.bundleSha256);
    assert.equal(note.receipt.receiptId, live[key].verify.receiptId);
  }
  writeExchange(resolve(folder), entries);
}
function auditQueries(folder) {
  const entries = readExchange(resolve(folder), root);
  const pack = join(root, 'files.v5');
  const bytes = readFileSync(pack);
  assert.equal(digest(bytes), release.sha256);
  const image = openKnowledgeImageV5(bytes).materialize();
  assert.equal(image.stateRoot, release.stateRoot);
  // Verify a snapshot, so the CLI and the binding check see the same bytes.
  const local = join(scratch, 'audit-copy');
  writeExchange(local, entries);
  const live = {};
  for (const key of queryKeys) {
    const { name, note } = entries[key];
    const { verify, cite } = checkedReceipt(join(local, name), pack);
    const i = topics.findIndex(([v]) => v === key);
    const bound = bind(note, image.objects, i);
    assert.equal(verify.receiptId, note.receipt.receiptId);
    assert.equal(verify.principal, 'box:reader');
    live[key] = { query: topics[i][1], objectId: bound.objectId, verify, cite };
  }
  return live;
}
function compareDecisions({ rules, references, live }) {
  const input = { back: '4 15 0 124', dots: 6, front: '1 24 0 145' };
  const pending = openReview(input, rules, references, '0'.repeat(32));
  const q = pending.question;
  const first = q.pairs[0];
  const two = compileReview(parseRow(input.back, 6), 6, { ...rules, drift: null });
  assert.deepEqual(two.question.pairs, q.pairs);
  const results = [];
  for (const [caseName, marks, expected, front] of [
    ['Faithful punch log', '100110', 'punch', 'match'],
    ['Both first answers inverted', '010110', 'opposed'],
    ['All cells read one place right, edge marked', '011000', 'guard'],
    ['An unclear observation', '10?110', 'partial'],
    ['A real scan OR the whole strip read backwards', '011010', 'scan', 'different'],
  ]) {
    const before = inspectSites(
      { ...input, observation: { ...first, marks: marks.slice(0, 2) } },
      rules.primary
    );
    const middle = two.assess(marks.slice(0, 4));
    const packet = acceptReply(pending, makeReply(q, marks), rules, references);
    const final = replayReview(JSON.parse(JSON.stringify(packet)), rules, references).evaluation;
    assert.ok([final.decision, final.reason].includes(expected));
    assert.equal(final.comparison?.outcome, front);
    if (expected === 'guard') {
      assert.equal(before.decision, 'scan');
      assert.equal(middle.decision, 'scan');
      assert.deepEqual(final.revisit, [{ cell: 1, site: 4 }]);
    }
    results.push({
      caseName,
      marks,
      onePair: before.decision,
      twoPairs: middle.decision,
      final: final.decision,
      reason: final.reason,
      revisit: final.revisit,
      front: final.comparison?.outcome ?? null,
    });
  }
  const alternating = openReview({ back: '0 1 0 1', dots: 6 }, rules, references, '0'.repeat(32));
  assert.equal(alternating.evaluation.decision, 'realign');
  const hard = { back: '1 2 4 0 0', front: '0 0 1 5 4', dots: 6 };
  const runMixed = (strict, marks) => {
    const file = openReview({ ...hard, strict }, rules, references, '0'.repeat(32));
    return acceptReply(file, makeReply(file.question, marks), rules, references).evaluation;
  };
  const ordinary = runMixed(false, '0101');
  const careful = runMixed(true, '01010');
  assert.equal(ordinary.decision, 'punch');
  assert.equal(careful.reason, 'guard');
  assert.deepEqual(careful.revisit, [{ cell: 3, site: 4 }]);
  assert.equal(runMixed(true, '10101').comparison.outcome, 'match');
  const mixed = {
    input: hard,
    truth: 'scan',
    mistake: 'One place right into a neighbour marked 1, plus a false dent at cell 4 site 2.',
    standard: ordinary.decision,
    strict: careful.decision,
    revisit: careful.revisit,
  };
  return {
    input,
    pairs: q.pairs,
    guards: q.guards,
    results,
    alternating: alternating.evaluation.decision,
    mixed,
    live: Object.values(live).map((v) => ({
      query: v.query,
      objectId: v.objectId,
      verified: v.verify.ok,
      receipt: v.verify.receiptId,
      bundle: v.cite.bundleSha256,
    })),
  };
}
function localJSON(raw) {
  if (Buffer.byteLength(raw) > 524288) throw new RowError('too large', 'report');
  try {
    return JSON.parse(raw.replace(/^\ufeff/u, ''));
  } catch {
    throw new RowError('expected JSON', 'report');
  }
}
function inputFile(name) {
  try {
    const s = statSync(name);
    if (!s.isFile() || s.size > 524288) throw new RowError('expected a small file', 'report');
    return localJSON(readFileSync(name, 'utf8'));
  } catch (error) {
    if (error instanceof RowError) throw error;
    throw new RowError('cannot read file', 'report');
  }
}
async function readBounded(limit) {
  let raw = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    raw += chunk;
    if (raw.length > limit) throw new RowError('too large', 'report');
  }
  if (Buffer.byteLength(raw) > limit) throw new RowError('too large', 'report');
  return raw;
}
async function standardInput() {
  return localJSON(await readBounded(524288));
}
// A host with several private jobs can reuse the three live rule fetches.
// Never send records to MCP. Validate every result before printing any of them.
async function runBatch(trial, receipts) {
  const raw = await readBounded((trial ? 64 : 8) * 1024 * 1024);
  const lines = trial ? null : raw.replace(/\r?\n$/, '').split(/\r?\n/);
  if (lines && lines.length > 128) throw new RowError('too many jobs', 'report');
  const { pin, evidence } = verify(root, false);
  const { rules, references, live } = await liveReview(pin, evidence);
  if (trial) {
    const { driftTrial } = await import('./study/drift-trial.mjs');
    const output = driftTrial(raw, rules, true);
    exportQueries(receipts, live);
    console.log(JSON.stringify({ reproduced: true, output, live }, null, 2));
    return;
  }
  const jobs = lines.map((line, i) => {
    try {
      const value = localJSON(line);
      if (value?.format === reviewFormat) return replayReview(value, rules, references);
      return openReview(value, rules, references, randomBytes(16).toString('hex'));
    } catch (error) {
      if (error instanceof RowError) throw new RowError(error.code, 'line ' + (i + 1));
      throw error;
    }
  });
  exportQueries(receipts, live);
  console.log(
    JSON.stringify({
      jobs,
      partialConflicts: jobs.map(explainPartial),
      live,
      scope: 'Private reports. All jobs used the same three live guide queries.',
    })
  );
}
async function reviewCommand(command, files, receipts, privateOutput) {
  const value =
    command === 'demo'
      ? null
      : command === 'accept' || (command === 'review' && files.length)
        ? inputFile(files[0])
        : await standardInput();
  const answer = command === 'accept' ? inputFile(files[1]) : null;
  const { pin, evidence } = verify(root, false);
  const context = await liveReview(pin, evidence);
  const { rules, references, live } = context;
  if (command === 'demo') {
    const example = compareDecisions(context);
    exportQueries(receipts, live);
    console.log(JSON.stringify(example, null, 2));
    return;
  }
  const rechecked = value?.format === reviewFormat;
  let report;
  if (command === 'accept') {
    report = acceptReply(value, answer, rules, references);
  } else if (rechecked && command === 'review') {
    report = replayReview(value, rules, references);
  } else {
    report = openReview(value, rules, references, randomBytes(16).toString('hex'));
  }
  if (command === 'issue') {
    const out = resolve(files[0]);
    try {
      mkdirSync(out, { mode: 0o700 });
    } catch {
      throw new RowError('use a new writable directory', 'issue');
    }
    write(join(out, 'private.json'), report);
    if (report.evaluation.decision === 'ask') {
      writeFileSync(join(out, 'question.html'), readerHTML(report.question), { flag: 'wx' });
    }
  }
  if (privateOutput) {
    try {
      writeFileSync(resolve(privateOutput), JSON.stringify(report, null, 2) + '\n', {
        flag: 'wx',
        mode: 0o600,
      });
    } catch {
      throw new RowError('use a new private file', 'report');
    }
  }
  exportQueries(receipts, live);
  console.log(
    JSON.stringify(
      {
        rechecked,
        report,
        partialConflict: explainPartial(report),
        live,
        scope: 'Private output. Share only the generated question.html. Receipts cover the guide queries.',
      },
      null,
      2
    )
  );
}

function walkthrough({ rule, reference, live }) {
  const input = { back: '4 15 0 124', dots: 6, front: '1 24 0 145' };
  const { pair } = askSites({ back: input.back, dots: input.dots }, rule);
  assert.deepEqual(pair, { left: 1, right: 4, site: 1 });
  const rows = [];
  for (const [marks, decision, outcome] of [
    ['10', 'punch', 'match'],
    ['01', 'scan', 'different'],
    ['11', 'conflict', null],
    ['00', 'conflict', null],
    ['?0', 'wait', null],
  ]) {
    const row = spotReport({ ...input, observation: { ...pair, marks } }, rule, reference);
    const r = replaySpots(JSON.parse(JSON.stringify(row)), rule, reference).evaluation;
    assert.equal(r.decision, decision);
    assert.equal(r.comparison?.outcome ?? null, outcome);
    rows.push({ marks, decision, outcome, front: r.comparison?.interpretations[0].reconstructedFront ?? null });
  }
  assert.equal(inspectSites({ back: '1 24 1', dots: 6 }, rule).decision, 'indistinguishable');
  return { input, pair, rows, reference, live };
}

async function inspectPaper() {
  // Baseline. A raw 1 means a depression on the back.
  const value = await standardInput();
  const { pin, evidence } = verify(root, false);
  const { rule, reference, live } = await liveSpots(pin, evidence);
  const rechecked = value?.format === spotFormat;
  const report = rechecked ? replaySpots(value, rule, reference) : spotReport(value, rule, reference);
  console.log(
    JSON.stringify(
      {
        rechecked,
        report,
        live: { query: live.query, objectId: live.objectId, verify: live.verify, cite: live.cite },
        scope:
          'Conditional on a complete and faithful record, fixed top, correct face and accurate answers. The receipt covers the fixed guide query.',
      },
      null,
      2
    )
  );
}

async function record(out) {
  mkdirSync(out);
  const pin = build(out);
  const pack = join(out, 'files.v5'),
    cfg = mountConfig(out, pin, join(scratch, 'receiver'));
  const records = {};
  await session(cfg, async (call) => {
    const state = await call('knolo_status');
    assert.equal(state.mounts[0].stateRoot, pin.stateRoot);
    const status = await call('knolo_verify', { imageId: 'slate' });
    assert.equal(status.results[0].valid, true);
    assert.equal(status.results[0].stateRoot, pin.stateRoot);
    for (const [i, [key, query]] of topics.entries()) {
      const { record: entry } = await retrieve(call, pin, pack, cfg, out, i);
      records[key] = entry;
      const title = entry.title;
      console.log(
        'MCP ' + key + ' / ' + title + ' / ' + (records[key].result.outcome ?? records[key].result.error)
      );
    }
  });
  write(join(out, 'evidence.json'), records);
  console.log(JSON.stringify(pin));
}
// Replay integrity and answer relevance are separate checks. A valid receipt
// for one topic cannot stand in for the object answering another topic.
function bind(note, objects, index) {
  const hit = note.receipt.queryResult.hits;
  assert.equal(hit.length, 1);
  const chunk = objects.find((o) => o.id === hit[0].objectId);
  assert.equal(chunk?.kind, 'chunk');
  const text = Buffer.from(chunk.bytes).toString('utf8');
  assert.ok(text.startsWith('source: cards/field-guide.md\nlocator: lines '));
  const content = text.slice(text.indexOf('\n\n') + 2).trim();
  if (content !== sections[index]) throw new Error('Wrong card for ' + topics[index][0]);
  assert.equal(note.receipt.query, topics[index][1]);
  assert.deepEqual(note.receipt.returned, [{ objectId: chunk.id, start: 0, end: chunk.bytes.length }]);
  return { objectId: chunk.id, title: content.split('\n')[0].slice(2), result: probe(content) };
}
function verify(folder, verbose = true) {
  const pin = read(join(folder, 'pin.json'));
  bindEdition(pin);
  const pack = join(folder, 'files.v5');
  const bytes = readFileSync(pack);
  assert.equal(digest(bytes), pin.sha256);
  assert.equal(digest(guide), pin.guideSha256);
  run(cli, ['verify', pack]);
  const image = openKnowledgeImageV5(bytes).materialize();
  assert.equal(image.stateRoot, pin.stateRoot);
  assert.equal(image.objects.length, sections.length);
  const evidence = read(join(folder, 'evidence.json'));
  const policy = read(join(folder, 'policy.json'));
  const notes = [];
  assert.deepEqual(
    Object.keys(evidence),
    topics.map(([key]) => key)
  );
  for (const [i, [key, query]] of topics.entries()) {
    const filename = 'receipt-' + key + '.json';
    const path = join(folder, filename);
    const note = read(path);
    assert.deepEqual(note.policy, policy);
    assert.deepEqual(note.pack, { byteSha256: pin.sha256, stateRoot: pin.stateRoot });
    const checked = checkedReceipt(path, pack);
    const relevant = bind(note, image.objects, i);
    assert.deepEqual(evidence[key], { query, filename, ...checked, ...relevant });
    notes.push(note);
    if (verbose) console.log(key + ' / verified / ' + relevant.title);
  }
  // Every receipt just verified. Only the diagonal bindings answer the right question.
  let rejected = 0;
  for (let i = 0; i < notes.length; i++)
    for (let j = 0; j < notes.length; j++)
      if (i !== j) {
        assert.throws(() => bind(notes[i], image.objects, j), /Wrong card for/);
        rejected++;
      }
  if (verbose)
    console.log(
      'Rejected ' + rejected + ' mismatched bindings. All ' + notes.length + ' receipts verified and cited.'
    );
  return { pin, evidence, image, notes, policy };
}
async function replay() {
  const edition = verify(root);
  const { pin, evidence } = edition;
  const stored = compareSaved();
  const difference = comparisonSummary(stored);
  console.log(
    'Same question / ' + difference.status + ' / ' + difference.reads.map((x) => x.card).join(' -> ')
  );
  for (const path of await recoverSaved(edition, stored))
    console.log(
      'Tools ' +
        path.tools +
        ' / ' +
        path.trace.map((t) => t.card + ' ' + t.action).join(' -> ') +
        ' / ' +
        path.paper.marks +
        ' / ' +
        path.paper.reason +
        ' / recheck cell 1 site 4.'
    );
  await tryReceiver(pin, evidence);
  const demo = walkthrough(await liveSpots(pin, evidence));
  const sessionRules = await liveReview(pin, evidence);
  const guarded = compareDecisions(sessionRules);
  const folder = join(scratch, 'transfer');
  exportQueries(folder, sessionRules.live);
  assert.deepEqual(auditQueries(folder), sessionRules.live);
  console.log('Recipient reverified the same three fresh queries from the receipt-only folder.');
  for (const x of guarded.results)
    console.log(
      x.caseName + ' / ' + [x.onePair, x.twoPairs, x.final].join(' -> ') + ' / ' + (x.front ?? 'withheld')
    );
  console.log(
    'Paired observation / ' +
      demo.rows.map((e) => e.marks + ' ' + e.decision + ' ' + (e.outcome ?? 'stop')).join(', ')
  );
  const out = join(scratch, 'fresh');
  await record(out);
  const fresh = verify(out, false);
  assert.deepEqual(pin, fresh.pin);
  for (const [key] of topics) {
    for (const field of ['query', 'objectId', 'title', 'result'])
      assert.deepEqual(fresh.evidence[key][field], evidence[key][field]);
  }
  console.log('Same image bytes, state root, nine selected objects and nine probe results.');
}
// An independent consumer can mount the shipped bytes without rebuilding them.
// These are fixed regression cases, not a measure of arbitrary search accuracy.
async function tryReceiver(pin, evidence) {
  const cfg = mountConfig(root, pin, join(scratch, 'consumer'));
  await session(cfg, async (call) => {
    for (const [key, query] of consumerQuestions) {
      const result = await call('knolo_search', { query, imageIds: ['slate'], limit: 1 });
      assert.equal(
        result.hits[0]?.objectId,
        key === null ? undefined : evidence[key].objectId,
        query + ' / Unexpected first hit. Restore the locked dependencies and run node proof.mjs compare.'
      );
    }
  });
  console.log('Consumer mount / nine top hits and two empty controls as expected.');
}
function snapshot(source, path, bound) {
  const file = lstatSync(source);
  assert.ok(file.isFile() && file.size > 0 && file.size <= bound);
  const bytes = readFileSync(source);
  assert.equal(bytes.length, file.size);
  writeFileSync(path, bytes, { flag: 'wx', mode: 0o600 });
  return bytes;
}

// Read each input once. Both official CLI calls and the comparison use
// the same snapshot. Avoid putting queries, names or paths in the output.
function checkPair([image, left, right], folder) {
  const pack = join(folder, 'input.v5');
  snapshot(image, pack, 32 * 1024 * 1024);
  const citations = [];
  const notes = [left, right].map((input, i) => {
    const path = join(folder, i + '.json');
    const bytes = snapshot(input, path, 1024 * 1024);
    const note = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    assert.equal(note.version, 'knolo-receipt-bundle-v1');
    assert.equal(note.type, 'openclaw-knolo-query-v1');
    assert.equal(note.redacted?.caller, true);
    const { verify, cite } = checkedReceipt(path, pack);
    assert.equal(verify.receiptId, note.receipt.receiptId);
    assert.equal(verify.principal, note.principal);
    assert.equal(cite.version, 'knolo-verified-answer-v1');
    const identity = { byteSha256: verify.byteSha256, stateRoot: verify.stateRoot };
    const reference = note.pack.reference;
    if (reference !== undefined) assert.equal(typeof reference, 'string');
    assert.deepEqual(note.pack, reference === undefined ? identity : { ...identity, reference });
    assert.deepEqual(cite.pack, note.pack);
    assert.ok(Array.isArray(note.receipt.returned) && Array.isArray(note.receipt.queryResult.hits));
    // Keep publisher labels in the comparison but out of the host log.
    citations.push({ version: cite.version, bundleSha256: cite.bundleSha256, pack: identity });
    return note;
  });
  return { notes, report: { ...compareReads(...notes), citations } };
}
function compareSaved() {
  const local = () => mkdtempSync(join(scratch, 'compare-'));
  bindEdition(read(join(root, 'pin.json')));
  const evidence = read(join(root, 'evidence.json'));
  const manifest = read(join(root, 'study', 'reads.json'));
  const stored = {};
  for (const [key, expected, query, cards] of [
    ['tools', 'review-return', consumerQuestions[6][1], ['spots', 'blank']],
    ['short', 'same-read', evidence.spots.query, ['spots', 'spots']],
    ['control', 'review-plan', consumerQuestions[8][1], ['drift', 'drift']],
  ]) {
    const files = ['0.2.2', '0.2.5'].map((tools, i) => {
      const item = manifest[key][i];
      assert.equal(item.tools, tools);
      assert.equal(item.key, cards[i]);
      assert.equal(item.file, key + '-' + tools + '.json');
      return join(root, 'study', item.file);
    });
    const result = checkPair([join(root, 'files.v5'), ...files], local());
    assert.equal(result.report.status, expected);
    for (const [i, note] of result.notes.entries()) {
      assert.equal(result.report.citations[i].bundleSha256, 'sha256-' + manifest[key][i].sha256);
      assert.equal(note.receipt.query, query);
      const saved = read(join(root, 'receipt-' + cards[i] + '.json'));
      assert.deepEqual(note.receipt.returned, saved.receipt.returned);
      assert.deepEqual(note.policy, saved.policy);
    }
    stored[key] = result;
  }
  return stored;
}
function comparisonSummary(stored) {
  const example = describeExample(stored.tools, read(join(root, 'evidence.json')), release);
  return { ...example, shortQuery: stored.short.report.status, control: stored.control.report.status };
}
function makeCatalog({ pin, evidence, image, policy }) {
  return { pin, evidence, policy, guide: sections, documents: cardTexts(image, evidence) };
}
async function recoverSaved(edition, stored) {
  const catalog = makeCatalog(edition);
  const cross = edition.notes[topics.findIndex(([k]) => k === 'cross')];
  return Promise.all(
    [0, 1].map((i) =>
      runRoute(
        i,
        (key) => {
          const shared = key === 'cross';
          const note = shared ? cross : stored[key].notes[i];
          const cite = shared ? edition.evidence.cross.cite : stored[key].report.citations[i];
          const file = shared
            ? edition.evidence.cross.filename
            : 'study/' + key + '-' + ['0.2.2', '0.2.5'][i] + '.json';
          return { note, doc: recordedGet(note, catalog), bundleSha256: cite.bundleSha256, file };
        },
        catalog
      )
    )
  );
}
function compareFiles(args) {
  if (!args.length) return comparisonSummary(compareSaved());
  try {
    return checkPair(args, mkdtempSync(join(scratch, 'compare-'))).report;
  } catch {
    throw new RowError('expected one image and two verifiable caller-redacted query bundles', 'compare');
  }
}
function coverageFiles(args) {
  try {
    const { notes, report } = checkPair(args.slice(0, 3), mkdtempSync(join(scratch, 'coverage-')));
    const fields = args.slice(3);
    if (!fields.every((x) => /^(0|[1-9][0-9]*)$/.test(x))) throw new TypeError();
    const [entry, start, end] = fields.map(Number);
    const span = fields.length ? { entry, start, end } : undefined;
    return { ...checkCoverage(...notes, span), citations: report.citations };
  } catch {
    throw new RowError(
      'check the image, both caller-redacted query bundles and any requested byte range',
      'coverage'
    );
  }
}
async function readers(wording = false, codex) {
  const edition = verify(root, false);
  const { pin, evidence } = edition;
  let client = session;
  if (codex) {
    const { codexSession } = await import('./study/codex-session.mjs');
    client = codexSession(codex, env);
  }
  const compare = wording ? (await import('./study/wording.mjs')).compareWording : compareReaders;
  return compare({
    root,
    scratch,
    pin,
    evidence,
    client: codex ? 'codex-app-server' : 'mcp-stdio',
    topics,
    mountConfig,
    session: client,
    checkPair,
    checkedReceipt,
    catalog: makeCatalog(edition),
    exportReceipt: (id, cfg, file) =>
      run(cli, ['receipt', 'export', id, '--config', cfg, '--out', file, '--redact']),
  });
}
async function deliver(args) {
  try {
    const { onWorksheet, onAnotherPack } = await import('./delivery-run.mjs');
    const host = {
      root, scratch, snapshot, checkedReceipt, session,
      runCLI: (options) => run(cli, options),
    };
    const both = args[0] === 'both';
    const codex = both && args[1] === 'codex';
    const inputs = args.slice(both ? 1 : 0);
    const external = inputs.length > 0 && !codex;
    if (external && ![2, 5].includes(inputs.length)) throw Error();
    if (codex) {
      assert.equal(args.length, 3);
      const { codexSession } = await import('./study/codex-session.mjs');
      host.session = codexSession(args[2], env);
    }
    let evidence;
    if (!external) {
      bindEdition(read(join(root, 'pin.json')));
      assert.equal(digest(readFileSync(join(root, 'files.v5'))), release.sha256);
      evidence = read(join(root, 'evidence.json'));
    }
    const versions = both ? ['0.2.2', '0.2.5'] : ['0.2.2'];
    const runs = [];
    for (const tools of versions) {
      host.program = readerProgram(tools === '0.2.2' ? root : join(root, 'study'), tools);
      const outcome = external ? await onAnotherPack(host, inputs, both) : await onWorksheet(host, evidence);
      runs.push({ tools, ...outcome });
    }
    return {
      client: codex ? 'codex-app-server' : 'mcp-stdio',
      scope: 'Live searches and separate authorized reads. Search receipts do not cover gets.' +
        (external ? '' : ' Simulated paper.'),
      runs,
    };
  } catch {
    const tip = args[0] === 'both' ? 'Install both lockfiles.' : 'Install the root lockfile.';
    throw new RowError(
      'Delivery held. ' + tip + ' Check arguments, pins, permissions and byte ranges. ' +
      'If over the read budget, choose a smaller reviewed span. See DELIVERY.md.', 'deliver'
    );
  }
}
async function decide() {
  // Only fixed guide queries travel to MCP during record/replay. Custom data stays in this process.
  const report = readReport(await readBounded(524288));
  const { comparison: row, rechecked } = report;
  const { evidence } = verify(root, false);
  const references = cardKeys(report).map((k) => ({
    title: evidence[k].title,
    filename: evidence[k].filename,
    objectId: evidence[k].objectId,
    cite: evidence[k].cite,
  }));
  console.log(
    JSON.stringify(
      {
        rechecked,
        row,
        references,
        scope:
          'The receipts cover guide queries. This local comparison depends on the supplied order, alignment and positions.',
      },
      null,
      2
    )
  );
}
const [command, ...args] = process.argv.slice(2);
try {
  let receipts, privateOutput;
  while (args.length >= 2 && ['--receipts', '--report'].includes(args.at(-2))) {
    const dest = args.pop(),
      flag = args.pop();
    if (!dest || dest.startsWith('--')) throw new RowError('expected an output name', 'usage');
    if (
      flag === '--receipts' &&
      !receipts &&
      ['demo', 'issue', 'accept', 'review', 'batch', 'trial', 'order', 'map'].includes(command)
    )
      receipts = dest;
    else if (flag === '--report' && !privateOutput && ['accept', 'review'].includes(command))
      privateOutput = dest;
    else throw new RowError('unexpected or repeated option', 'usage');
  }
  if (args.some((x) => !x || x.startsWith('--'))) throw new RowError('unexpected argument', 'usage');
  const arg = args[0];
  if (
    (command === 'review' && args.length <= 1) ||
    (['issue', 'accept', 'demo'].includes(command) && args.length === { issue: 1, accept: 2, demo: 0 }[command])
  )
    await reviewCommand(command, args, receipts, privateOutput);
  else if (['batch', 'trial'].includes(command) && !args.length) await runBatch(command === 'trial', receipts);
  else if (command === 'compare' && [0, 3].includes(args.length))
    console.log(JSON.stringify(compareFiles(args), null, 2));
  else if (command === 'baseline' && args.length === 3) {
    const comparison = compareFiles(args);
    const policy = checkBaseline(comparison);
    console.log(JSON.stringify({ ...policy, comparison }, null, 2));
    if (!policy.pass) process.exitCode = 1;
  } else if (command === 'coverage' && [3, 6].includes(args.length)) {
    const result = coverageFiles(args);
    console.log(JSON.stringify(result, null, 2));
    if (!result.covered) process.exitCode = 1;
  } else if (command === 'classroom' && (!args.length || (args.length === 1 && arg === 'study'))) {
    const { classroom } = await import('./receipt-map/classroom.mjs');
    await classroom({ root, scratch, session, digest }, arg === 'study');
  } else if (command === 'map' && args.length <= 1) {
    try {
      const { demo } = await import('./receipt-map/demo.mjs');
      await demo({ root, scratch, session }, receipts, arg);
    } catch {
      throw new RowError('Check both installs, use a searchable question and choose a new output folder. See receipt-map/README.md.', 'map');
    }
  } else if (command === 'order') {
    let hint = 'Install the root and study dependencies. See ORDER.md.';
    try {
      const { orderCommand } = await import('./order.mjs');
      process.exitCode = await orderCommand(args, { root, scratch, session }, message => { hint = message; }, receipts);
    } catch {
      throw new RowError('Order check stopped. ' + hint, 'order');
    }
  } else if (command === 'scopes') {
    try {
      const { scopeCommand } = await import('./mcp-scope.mjs');
      await scopeCommand(args, { root, scratch, session });
    } catch {
      throw new RowError(
        'Scope check stopped. Check both installs. For a downloaded ZIP, use the digest for scope/report.json, not run/report.json. See RECEIVE.md.',
        'scope'
      );
    }
  } else if (command === 'deliver') {
    console.log(JSON.stringify(await deliver(args), null, 2));
  } else if (command === 'recover' && !args.length) {
    const edition = verify(root, false);
    const saved = compareSaved();
    const recovery = await recoverSaved(edition, saved);
    console.log(
      JSON.stringify(
        { source: 'Verified searches and full cards from the pinned V5. Simulated paper.', recovery },
        null,
        2
      )
    );
  } else if (command === 'readers' && !args.length) console.log(JSON.stringify(await readers(), null, 2));
  else if (command === 'wording' && (!args.length || (args.length === 2 && arg === 'codex')))
    console.log(JSON.stringify(await readers(true, args[1]), null, 2));
  else if (command === 'audit' && args.length === 1 && arg)
    console.log(
      JSON.stringify(
        { live: auditQueries(arg), scope: 'Three guide lookups only. No observations or verdicts.' },
        null,
        2
      )
    );
  else if (command === 'inspect' && args.length === 0) await inspectPaper();
  else if (command === 'record' && args.length === 1 && arg) await record(resolve(arg));
  else if (command === 'verify' && args.length === 0) verify(root);
  else if (command === 'replay' && args.length === 0) await replay();
  else if (command === 'mount' && args.length === 1 && arg) {
    const { pin } = verify(root, false);
    console.log(mountConfig(root, pin, resolve(arg)));
  } else if (command === 'decide' && args.length === 0) await decide();
  else
    throw new RowError(
      'Use demo, review [private.json], issue <new-directory>, accept <private.json> <reply.json>, batch, trial, audit <receipt-directory>, compare [image before after], baseline <image before after>, coverage <image reviewed candidate> [entry start end], classroom [study], deliver [both] [image reviewed [entry start end]], map [question] [--receipts new-directory], scopes [check digest], order [check runDigest companion companionDigest ID] [--receipts new-directory], recover, readers, wording [codex absolute-path], verify, replay, inspect, decide, mount <new-directory> or record <new-directory>',
      'usage'
    );
} catch (error) {
  if (!(error instanceof RowError)) throw error;
  console.error(error.message);
  process.exitCode = 2;
} finally {
  if (
    dirname(scratch) === isolation &&
    /^turn-sheet-[\w-]+$/.test(basename(scratch)) &&
    realpathSync(scratch) === scratch
  )
    rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
}
