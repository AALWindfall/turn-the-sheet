// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import * as core from '@knolo/core';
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
  return result.stdout;
}

async function example(t, query = 'fieldwork') {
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
  const service = await KnoloOpenClawService.create({ mounts, auditDir: dir, grokHome: dir });
  // Ask for the empty source first, reversing the configured order.
  const request = { query, imageIds: ['private-1', 'private-0'], limit: 2 };
  const response = await service.search(request, { agentId: 'reader' });
  const pairs = [];
  for (const { imageId, receiptId } of response.receipts) {
    const path = join(dir, receiptId + '.json');
    await runReceiptCli(['export', receiptId, '--audit-dir', dir, '--policy', policyPath, '--redact', '--out', path],
      { core, print() {} });
    pairs.push(mounts.find(m => m.id === imageId).path, path);
  }
  let n = 0;
  const output = join(dir, 'new');
  function save(code, req = request, res = response, files = pairs) {
    const args = write('request-' + ++n, JSON.stringify(req));
    const reply = write('response-' + n, JSON.stringify(res));
    return run('save', code, args, reply, output, ...files);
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
