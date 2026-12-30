// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import * as core from '@knolo/core';
import { createKnoloMcpServer } from '@knolo/mcp';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { KnoloOpenClawService } from '@knolo/tools';
import { runReceiptCli } from '../node_modules/@knolo/cli/bin/receipt.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const json = file => JSON.parse(readFileSync(file));
function run(command, code, ...args) {
  const result = spawnSync(process.execPath, [join(import.meta.dirname, command + '.mjs'), ...args],
    { encoding: 'utf8', timeout: 15000, windowsHide: true });
  assert.doesNotMatch(result.stdout + result.stderr, /fieldwork|quokka|private-|qr_|sha256-|交接/);
  assert.equal(result.status, code, result.stderr);
  if (code === 2) assert.equal(result.stdout, '');
  return code === 2 ? result.stderr : result.stdout;
}

// Exercise the published MCP handler. The service itself rejects an over-limit
// request. Its adapter accepts it, capping the per-image plan before dispatch.
async function viaMcp(service, request, maxHits) {
  const server = createKnoloMcpServer({ service, agentId: 'reader', maxHits, graphs: new Map() });
  const [client, transport] = InMemoryTransport.createLinkedPair();
  await server.connect(transport);
  await client.start();
  let id = 0;
  const call = async (method, params) => {
    const next = ++id;
    const reply = new Promise((resolve, reject) => {
      client.onmessage = msg => { if (msg.id === next) resolve(msg); };
      client.onerror = reject;
    });
    await client.send({ jsonrpc: '2.0', id: next, method, params });
    const msg = await reply;
    assert.equal(msg.error, undefined);
    return msg.result;
  };
  try {
    await call('initialize', { protocolVersion: '2025-11-25', capabilities: {},
      clientInfo: { name: 'private-test', version: '1' } });
    await client.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    const result = await call('tools/call', { name: 'knolo_search', arguments: request });
    assert.ok(!result.isError);
    assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
    return result.structuredContent;
  } finally {
    await server.close();
    await client.close();
  }
}

async function example(t, query = 'fieldwork', limit = 2, maxHits = 2) {
  const dir = mkdtempSync(join(tmpdir(), 'private-capture-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const write = (name, bytes) => {
    const path = join(dir, name);
    writeFileSync(path, bytes, { flag: 'wx', mode: 0o600 });
    return path;
  };
  const principal = 'box:reader';
  const policy = { version: 1, default: 'deny',
    rules: ['query', 'read'].map(action => ({ effect: 'allow', action, principal, kind: 'chunk' })) };
  const policyPath = write('policy.json', JSON.stringify(policy));
  const mounts = ['fieldwork 交接', 'silent hills'].map((text, i) => {
    const image = core.createKnowledgeImageV5({ policy, objects: [{ kind: 'chunk', meta: {}, bytes: Buffer.from(text) }] }).bytes;
    return { id: 'private-' + i, path: write(i + '.v5', image), policyPath, principal, agents: ['reader'],
      sha256: sha(image), stateRoot: core.mountKnowledgeImageV5(image).stateRoot };
  });
  const service = await KnoloOpenClawService.create({ mounts, auditDir: dir, grokHome: dir, maxHits });
  // Ask for the empty source first, reversing the configured order.
  const request = { query, imageIds: ['private-1', 'private-0'], limit };
  const response = limit !== maxHits ? await viaMcp(service, request, maxHits) :
    await service.search(request, { agentId: 'reader' });
  const pairs = [];
  for (const { imageId, receiptId } of response.receipts) {
    const path = join(dir, receiptId + '.json');
    await runReceiptCli(['export', receiptId, '--audit-dir', dir, '--policy', policyPath, '--redact', '--out', path],
      { core, print() {} });
    pairs.push(mounts.find(m => m.id === imageId).path, path);
  }
  let n = 0;
  const output = join(dir, 'new');
  function save(code, req = request, res = response, files = pairs, ...flags) {
    const args = write('request-' + ++n, JSON.stringify(req));
    const reply = write('response-' + n, JSON.stringify(res));
    return run('save', code, ...flags, args, reply, output, ...files);
  }
  return { request, response, pairs, save, output, write };
}

const envelope = response => ({
  content: [{ type: 'text', text: JSON.stringify(response) }], structuredContent: response,
});

test('save an MCP result and check an independent view, keeping the empty source', async t => {
  const { request, response, pairs, save, output, write } = await example(t);
  const saved = save(0, request, envelope(response));
  const digest = sha(readFileSync(join(output, 'capture.json')));
  assert.ok(saved.includes(digest));
  assert.equal(json(join(output, 'capture.json')).version, 1);
  assert.deepEqual(readFileSync(join(output, 'receipt-1.json')), readFileSync(pairs[1]));
  const paired = join(output, 'paired.json');
  const check = (code, file) => JSON.parse(run('check', code, output, digest, '--display', file));
  const report = check(0, paired);
  assert.deepEqual(report.sources.map(s => s.hits), [0, 1]);
  const display = json(paired);
  display.rows[0].excerpt += 'private-change';
  assert.equal(check(1, write('changed.json', JSON.stringify(display))).rows[0].issue, 'text');
  save(2);
  assert.equal(sha(readFileSync(join(output, 'capture.json'))), digest);
  assert.equal(check(0, paired).ok, true);
});

test('two empty searches still need two sources in the view', async t => {
  const { output, save, write } = await example(t, 'quokka');
  save(0);
  const digest = sha(readFileSync(join(output, 'capture.json')));
  const view = json(join(output, 'paired.json'));
  assert.deepEqual([view.rows.length, view.sources.length], [0, 2]);
  view.sources.pop();
  const file = write('missing.json', JSON.stringify(view));
  assert.deepEqual(JSON.parse(run('check', 1, output, digest, '--display', file)).issues, ['ledger']);
});

test('stop before writing on inconsistent requests, envelopes or source files', async t => {
  const { request, response, save, output, pairs } = await example(t);
  const wrapped = envelope(response);
  save(2, { ...request, limit: 1 });
  save(2, { ...request, query: 'quokka' });
  save(2, { ...request, imageIds: [...request.imageIds].reverse() });
  save(2, request, { ...wrapped, isError: true });
  save(2, request, { ...wrapped, content: [{ type: 'text', text: '{}' }] });
  save(2, request, response, pairs.slice(2));
  save(2, request, response, [...pairs.slice(2), ...pairs.slice(0, 2)]);
  assert(!existsSync(output));
});

test('do not persist unexpected caller details in an otherwise valid response', async t => {
  const { request, response, save, output } = await example(t);
  for (const [list, key] of [['hits', 'caller'], ['receipts', 'sessionId']]) {
    const modified = structuredClone(response);
    modified[list][0][key] = 'private-marker';
    save(2, request, envelope(modified));
    assert(!existsSync(output));
  }
});

test('a configured maximum above the request preserves the smaller search limit', async t => {
  const { request, response, pairs, save, output } = await example(t, 'fieldwork', 2, 7);
  save(0, request, response, pairs, '--max-hits', '7');
  const digest = sha(readFileSync(join(output, 'capture.json')));
  const report = JSON.parse(run('check', 0, output, digest, '--display', join(output, 'paired.json')));
  assert.deepEqual(report.limits, { requested: 2, maxHits: 7, perSource: 2 });
});

test('bind the original request and a separately supplied MCP cap, even for an empty pack',
  { timeout: 60000 }, async t => {
    const { request, response, pairs, save, output, write } = await example(t, 'fieldwork', 7);
    assert.equal(request.limit, 7);
    assert.deepEqual([json(pairs[1]), json(pairs[3])].map(b => b.receipt.queryResult.plan.limit), [2, 2]);
    assert.match(save(2), /--max-hits/);
    for (const cap of ['1', '3', '0', '-1', '2.0', '02', '1001', '']) {
      save(2, request, response, pairs, '--max-hits', cap);
      assert.ok(!existsSync(output));
    }
    save(2, request, response, pairs, '--max-hits', '2', '--max-hits', '2');
    save(2, { ...request, limit: 1 }, response, pairs, '--max-hits', '2');
    assert.ok(!existsSync(output));
    const saved = save(0, request, envelope(response), pairs, '--max-hits', '2');
    const original = readFileSync(join(output, 'capture.json'));
    const digest = sha(original);
    assert.ok(saved.endsWith(digest + '\n'));
    const ref = JSON.parse(original);
    assert.equal(ref.version, 2);
    assert.deepEqual(ref.limits, { requested: 7, maxHits: 2 });
    const view = {
      query: request.query,
      sources: response.receipts.map(({ imageId, receiptId }) => ({ imageId, receiptId })),
      rows: response.hits.map(({ imageId, receiptId, objectId, start, end, excerpt }) =>
        ({ imageId, receiptId, objectId, start, end, excerpt })),
    };
    assert.equal(view.rows.length, 1);
    const display = write('display.json', JSON.stringify(view));
    const report = JSON.parse(run('check', 0, output, digest, '--display', display, '--top', '1'));
    assert.deepEqual(report.limits, { requested: 7, maxHits: 2, perSource: 2 });
    assert.deepEqual(report.sources.map(s => s.hits), [0, 1]);
    for (const limits of [null, {}, { requested: 7, maxHits: 3 }, { requested: 1, maxHits: 2 },
      { requested: 7, maxHits: '2' }, { requested: 7, maxHits: 2, extra: 1 }]) {
      const replacement = JSON.stringify({ ...ref, limits });
      writeFileSync(join(output, 'capture.json'), replacement);
      run('check', 2, output, sha(replacement), '--display', display);
    }
    const change = JSON.stringify({ ...ref, limits: { requested: 6, maxHits: 2 } });
    writeFileSync(join(output, 'capture.json'), change);
    run('check', 2, output, digest, '--display', display);
  });
