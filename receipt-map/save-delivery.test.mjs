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
import { readArchive } from './archive.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
function run(command, expected, ...args) {
  const { status, stdout, stderr } = spawnSync(process.execPath,
    [join(import.meta.dirname, command + '.mjs'), ...args],
    { encoding: 'utf8', timeout: 20000, windowsHide: true });
  assert.doesNotMatch(stdout + stderr, /orchard|交接|private-|qr_|sha256-|sensitive/i);
  assert.equal(status, expected, stderr);
  if (expected === 2) assert.equal(stdout, '');
  else assert.equal(stderr, '');
  return expected === 2 ? stderr : stdout;
}
const check = (path, code, status) => JSON.parse(run('check', status, path, code));

async function example(t, count) {
  const dir = mkdtempSync(join(tmpdir(), 'private-delivery-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  function write(name, data) {
    const path = join(dir, name);
    writeFileSync(path, data, { flag: 'wx', mode: 0o600 });
    return path;
  }
  const principal = 'box:reader';
  const policy = { version: 1, default: 'deny',
    rules: ['query', 'read'].map(action => ({ effect: 'allow', action, principal, kind: 'chunk' })) };
  const policyPath = write('policy.json', JSON.stringify(policy));
  const mounts = Array.from({ length: count }, (_, i) => {
    const bytes = Buffer.from(i ? 'orchard 交接 ' + i : 'quiet river');
    const image = core.createKnowledgeImageV5({ policy, objects: [{ kind: 'chunk', meta: {}, bytes }] }).bytes;
    return { id: 'private-' + i, path: write(i + '.v5', image), policyPath, principal, agents: ['reader'],
      sha256: sha(image), stateRoot: core.mountKnowledgeImageV5(image).stateRoot };
  });
  const service = await KnoloOpenClawService.create({ mounts, auditDir: dir, grokHome: dir, maxHits: 3 });
  const query = 'orchard';
  const request = { query, imageIds: mounts.map(m => m.id), limit: 1 };
  const response = await service.search(request, { agentId: 'reader' });
  const req = write('request.json', JSON.stringify(request));
  const res = write('response.json', JSON.stringify(response));
  const pairs = [];
  for (const [i, { receiptId }] of response.receipts.entries()) {
    const path = join(dir, i + '.json');
    await runReceiptCli(['export', receiptId, '--audit-dir', dir, '--policy', policyPath, '--redact', '--out', path],
      { core, print() {} });
    pairs.push(mounts[i].path, path);
  }
  // Project the outgoing host fields before running the capture command.
  const sources = response.receipts.map(({ imageId, receiptId }) => ({ imageId, receiptId }));
  const rows = response.hits.map(({ imageId, receiptId, objectId, start, end, excerpt }) =>
    ({ imageId, receiptId, objectId, start, end, excerpt }));
  assert.equal(rows.length, count - 1);
  let n = 0;
  function send(bytes, ...flags) {
    const folder = join(dir, 'saved-' + ++n);
    const path = write('out-' + n + '.json', bytes);
    const log = run('save', 0, '--display', path, ...flags, req, res, folder, ...pairs);
    const digest = sha(readFileSync(join(folder, 'capture.json')));
    const code = log.trimEnd().split('\n').at(-1);
    assert.ok(log.includes('\n' + digest + '\n'));
    assert.deepEqual(readFileSync(join(folder, 'display.json')), Buffer.from(bytes));
    return { folder, zip: join(folder, 'delivery.zip'), digest, code };
  }
  return { dir, write, req, res, pairs, send, view: { query, sources, rows } };
}

test('a two-row handoff keeps all eight receipts and the exact outgoing bytes', async t => {
  const { dir, send, view, req, res, pairs } = await example(t, 8);
  view.rows.length = 2;
  const bytes = ' \r\n' + JSON.stringify(view, null, '\t').replaceAll('\n', '\r\n') + '\r\n';
  const { folder, zip, digest, code } = send(bytes, '--max-hits', '3', '--top', '2');
  assert.equal(code, 'delivery:2:' + digest);
  const files = await readArchive(readFileSync(zip));
  assert.equal(files.size, 18);
  assert.ok(!files.has('paired.json'));
  for (const [name, data] of files) assert.deepEqual(Buffer.from(data), readFileSync(join(folder, name)));
  assert.equal(JSON.parse(readFileSync(join(folder, 'paired.json'))).rows.length, 7);
  const report = check(zip, code, 0);
  assert.deepEqual(check(folder, code, 0), report);
  assert.deepEqual([report.verified, report.matched, report.hidden, report.sources[0].hits], [8, 2, 5, 0]);
  assert.deepEqual(report.limits, { requested: 1, maxHits: 3, perSource: 1 });
  assert.equal(check(zip, digest, 1).rows[2].issue, 'missing');

  const plain = join(dir, 'capture-only');
  const log = run('save', 0, '--max-hits', '3', req, res, plain, ...pairs);
  assert.ok(log.endsWith(digest + '\n') && !log.includes('delivery:'));
  assert.deepEqual(readFileSync(join(plain, 'paired.json')), readFileSync(join(folder, 'paired.json')));
  for (const name of ['display.json', 'delivery.zip']) assert.ok(!existsSync(join(plain, name)));
});

test('keep evidence of omissions, wrong pairings and ID-only output without inferring a limit', async t => {
  const { send, view } = await example(t, 3);
  const missing = structuredClone(view);
  missing.sources.pop();
  missing.rows.pop();
  missing.rows[0].receiptId = view.sources[0].receiptId;
  const { zip, code, digest } = send(JSON.stringify(missing));
  assert.equal(code, 'delivery:all:' + digest);
  const report = check(zip, code, 1);
  assert.deepEqual(report.issues, ['length', 'ledger', 'rows']);
  assert.deepEqual(report.rows.map(row => row.issue), ['receipt', 'missing']);
  const first = { query: view.query, paths: view.rows.map(r => r.objectId), receiptId: view.sources[0].receiptId };
  const ids = send(JSON.stringify(first));
  assert.equal(ids.code, code);
  assert.ok(check(ids.zip, code, 1).issues.includes('paths-only'));
  const full = send(JSON.stringify(view), '--top', '1000');
  assert.equal(full.code, 'delivery:1000:' + digest);
  assert.equal(check(full.zip, full.code, 0).ok, true);
});

test('stop before creating a directory for unsafe displays, sizes and option combinations', async t => {
  const { dir, write, req, res, view, pairs } = await example(t, 2);
  const folder = join(dir, 'new');
  function stop(...flags) {
    const message = run('save', 2, ...flags, req, res, folder, ...pairs);
    assert.ok(!existsSync(folder));
    return message;
  }
  const raw = JSON.stringify(view);
  const path = write('private-host.json', raw);
  for (const top of ['', '0', '02', '2.0', '1001', '-1', 'all']) stop('--display', path, '--top', top);
  stop('--top', '1');
  stop('--display', path, '--top', '2', '--top', '3');
  stop('--display', path, '--display', path);
  assert.match(stop('--display', write('paired.json', raw)), /actual outgoing display/);
  const extra = { caller: 'sensitive' };
  const first = { query: view.query, paths: [], receiptId: 'id' };
  const invalid = [
    { ...view, ...extra }, { ...view, rows: [{ ...view.rows[0], ...extra }] },
    { ...view, sources: [{ ...view.sources[0], ...extra }] }, { ...view, sources: Array(9).fill(view.sources[0]) },
    { ...view, rows: Array(1001).fill(view.rows[0]) }, { ...view, rows: [{ ...view.rows[0], excerpt: extra }] },
    { ...view, rows: [{ ...view.rows[0], end: '1' }] }, { ...first, ...extra }, { ...first, paths: [extra] },
    { query: view.query, raw: extra },
  ].map(x => JSON.stringify(x));
  invalid.push('{"query":"sensitive",' + raw.slice(1), '\uFEFF' + raw, ' '.repeat(4 * 1024 * 1024) + raw);
  for (const [i, data] of invalid.entries()) {
    assert.match(stop('--display', write('private-' + i, data)), /display file/);
  }
  pairs[0] = write('large.v5', Buffer.alloc(16 * 1024 * 1024));
  assert.match(stop('--display', path), /16 MiB/);
});
