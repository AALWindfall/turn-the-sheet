// SPDX-License-Identifier: Apache-2.0
// Local MCP client. The only publisher input is the named guide. No Hub or host configuration.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
} from 'node:fs';
import { check, layouts, textRow, transform, describe, RowError } from './slate.mjs';
import { openKnowledgeImageV5 } from '@knolo/core';
import { readReport, cardKeys } from './report.mjs';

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
async function session(cfg, body) {
  const child = spawn(process.execPath, [mcp, '--config', cfg], {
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
  const call = async (name, args = {}) =>
    (await request('tools/call', { name, arguments: args })).structuredContent;
  const watchdog = setTimeout(() => child.kill(), 120000);
  try {
    const init = await request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'sheet-reader', version: '1.0.0' },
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
function mountConfig(folder, pin, dest) {
  const cfg = join(dest, 'knolo-mcp.json'),
    auditDir = join(dest, 'audit');
  mkdirSync(dest, { mode: 0o700 });
  mkdirSync(auditDir, { mode: 0o700 });
  write(cfg, {
    agentId: 'reader',
    auditDir,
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
      const a = await call('knolo_search', { query, imageIds: ['slate'], limit: 1 });
      const hit = a.hits[0],
        receipt = a.receipts[0];
      assert.ok(hit, 'No hit for ' + query);
      const { imageId, objectId, stateRoot } = hit;
      assert.equal(imageId, 'slate');
      assert.equal(stateRoot, pin.stateRoot);
      const doc = await call('knolo_get', { imageId, objectId, stateRoot });
      assert.equal(doc.start, 0);
      assert.equal(doc.end, Buffer.byteLength(doc.content));
      assert.equal(doc.stateRoot, pin.stateRoot);
      const body = doc.content.slice(doc.content.indexOf('\n\n') + 2).trim();
      assert.equal(body.split('\n')[0], sections[i].split('\n')[0], query);
      assert.equal(body, sections[i]);
      const title = body.split('\n')[0].slice(2);
      const filename = 'receipt-' + key + '.json',
        path = join(out, filename);
      assert.match(receipt.receiptId, /^qr_[a-f0-9]+$/);
      run(cli, ['receipt', 'export', receipt.receiptId, '--config', cfg, '--out', path, '--redact']);
      const { verify, cite } = checkedReceipt(path, pack);
      records[key] = { query, title, objectId, filename, verify, cite, result: probe(body) };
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
  // Every receipt just verified, but only six of the 36 topic bindings are valid.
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
  return { pin, evidence };
}
async function replay() {
  const { pin, evidence } = verify(root);
  await tryReceiver(pin, evidence);
  const out = join(scratch, 'fresh');
  await record(out);
  const fresh = verify(out, false);
  assert.deepEqual(pin, fresh.pin);
  for (const [key] of topics) {
    for (const field of ['query', 'objectId', 'title', 'result'])
      assert.deepEqual(fresh.evidence[key][field], evidence[key][field]);
  }
  console.log('Same image bytes, state root, six selected objects and six probe results.');
}
// An independent consumer can mount the shipped bytes without rebuilding them.
// These are fixed regression cases, not a measure of arbitrary search accuracy.
async function tryReceiver(pin, evidence) {
  const cfg = mountConfig(root, pin, join(scratch, 'consumer'));
  const probes = [
    ['order', 'Was the punch log recorded from the right?'],
    ['offset', 'How can two equal totals hide a missing mark?'],
    ['test', 'Which calibration strip distinguishes the four layouts?'],
    ['symmetry', 'Can symmetry hide the method?'],
    ['unicode', 'Where is the bottom pair in Unicode?'],
    ['blank', 'Can I trim blank advances at the ends?'],
    [null, 'weather forecast'],
    [null, 'guitar tuning'],
  ];
  await session(cfg, async (call) => {
    for (const [key, query] of probes) {
      const result = await call('knolo_search', { query, imageIds: ['slate'], limit: 1 });
      assert.equal(result.hits[0]?.objectId, key === null ? undefined : evidence[key].objectId, query);
    }
  });
  console.log('Consumer mount / six top hits and two empty controls as expected.');
}
async function decide() {
  // Only fixed guide queries travel to MCP during record/replay. Custom data stays in this process.
  let raw = '',
    report;
  process.stdin.setEncoding('utf8');
  try {
    for await (const chunk of process.stdin) {
      raw += chunk;
      if (raw.length > 524288) throw new RowError('too large', 'report');
    }
    report = readReport(raw);
  } catch (error) {
    if (!(error instanceof RowError)) throw error;
    console.error(error.message);
    process.exitCode = 2;
    return;
  }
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
const [command, arg] = process.argv.slice(2);
try {
  if (command === 'record' && arg) await record(resolve(arg));
  else if (command === 'verify' && !arg) verify(root);
  else if (command === 'replay' && !arg) await replay();
  else if (command === 'mount' && arg) {
    const { pin } = verify(root, false);
    console.log(mountConfig(root, pin, resolve(arg)));
  } else if (command === 'decide' && !arg) await decide();
  else throw new Error('Use verify, replay, decide, mount <new-directory> or record <new-directory>');
} finally {
  if (
    dirname(scratch) === isolation &&
    /^turn-sheet-[\w-]+$/.test(basename(scratch)) &&
    realpathSync(scratch) === scratch
  )
    rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
}
