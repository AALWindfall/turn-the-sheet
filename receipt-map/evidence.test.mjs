// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import * as core from '@knolo/core';
import { KnoloOpenClawService } from '@knolo/tools';
import { runReceiptCli } from '../node_modules/@knolo/cli/bin/receipt.mjs';
import { verifyEvidence } from './evidence.mjs';
import { capture, encode, evidenceFiles } from './files.mjs';
import { present } from './map.mjs';
import { audit } from './verify.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');
const principal = 'box:reader';
const policy = { version: 1, default: 'deny',
  rules: ['query', 'read'].map(action => ({ effect: 'allow', action, principal, kind: 'chunk' })) };
const build = (...chunks) => core.createKnowledgeImageV5({ policy,
  objects: chunks.map((text, i) => ({ kind: 'chunk', meta: { source: 'note-' + i }, bytes: Buffer.from(text) })) }).bytes;

async function fixture(t, { bom = false, cap = 128 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'sheet-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const write = (name, data) => {
    const path = join(dir, name);
    writeFileSync(path, data, { flag: 'wx', mode: 0o600 });
    return path;
  };
  const policyPath = write('policy.json', JSON.stringify(policy));
  const notes = build((bom ? '\uFEFF' : '') + 'fieldwork 交接记录 🐟', 'fieldwork café 🔍');
  const images = [notes, notes, build('quiet desert')];
  const mounts = images.map((image, i) => ({
    id: ['notes', 'alias', 'other'][i], path: write(i + '.v5', image), policyPath,
    principal, agents: ['reader'], sha256: sha(image), stateRoot: core.mountKnowledgeImageV5(image).stateRoot,
  }));
  const service = await KnoloOpenClawService.create({
    auditDir: dir, grokHome: dir, maxExcerptBytes: cap, mounts,
  });
  return async (query = 'fieldwork', limit = 2, redact = true) => {
    const response = await service.search({ query, limit }, { agentId: 'reader' });
    const pairs = [];
    for (const [i, { receiptId }] of response.receipts.entries()) {
      const args = ['export', receiptId, '--audit-dir', dir, '--policy', policyPath];
      if (redact) args.push('--redact');
      const note = await runReceiptCli(args, { core, print() {} });
      pairs.push({ image: images[i], bundle: Buffer.from(JSON.stringify(note)) });
    }
    return { response, pairs, query };
  };
}

const verify = ({ response, pairs, query }) => verifyEvidence(response, pairs, query);
async function reject(input, change = () => {}) {
  const copy = structuredClone(input);
  change(copy);
  await assert.rejects(verify(copy), { message: 'Could not verify search evidence.' });
}

test('interleaved rows from identical mounts retain their own evidence, including the empty mount', async t => {
  const search = await fixture(t);
  const run = await search();
  const { response, pairs } = run;
  const [a, b, c, d] = response.hits;
  response.hits = [a, c, b, d];
  assert.deepEqual(await verify(run), response.receipts.map(({ imageId, receiptId, stateRoot }, i) => ({
    imageId, receiptId, stateRoot, sha256: sha(pairs[i].image),
    bundleSha256: 'sha256-' + sha(pairs[i].bundle), hits: i === 2 ? 0 : 2,
  })));
  await reject(run, x => { x.response.hits = [b, c, a, d]; });
  await reject(run, x => { x.response.hits[0].receiptId = c.receiptId; });
  await reject(run, x => { [x.pairs[0], x.pairs[1]] = [x.pairs[1], x.pairs[0]]; });
  await reject(run, x => { x.pairs[0].image = x.pairs[2].image; });
  const fresh = await search();
  await reject(run, x => { x.pairs[0] = fresh.pairs[0]; });
  const differentLimit = await search('fieldwork', 1);
  await reject(run, x => {
    x.pairs[2] = differentLimit.pairs[2];
    x.response.receipts[2] = differentLimit.response.receipts[2];
  });
});

test('zero hits still need individual receipts and a searchable query', async t => {
  const search = await fixture(t);
  const run = await search('quokka');
  assert.deepEqual((await verify(run)).map(x => x.hits), [0, 0, 0]);
  await reject(run, x => { x.pairs.pop(); });
  await reject(run, x => { x.pairs[2] = x.pairs[0]; x.response.receipts[2] = x.response.receipts[0]; });
  await reject(run, x => { x.query = 'another question'; });
  await reject(await search('the'));
});

test('exact Unicode bytes survive shortened excerpts, a dropped leading BOM does not', async t => {
  const search = await fixture(t, { cap: 15 });
  const run = await search('"交接记录"');
  assert.deepEqual((await verify(run)).map(x => x.hits), [1, 1, 0]);
  const hit = run.response.hits[0];
  assert.equal(hit.excerpt, 'fieldwork 交');
  assert.equal(hit.end, Buffer.byteLength(hit.excerpt));
  await reject(run, x => { x.response.hits[0].excerpt = 'fieldwork 接'; });
  const withBom = await fixture(t, { bom: true });
  await reject(await withBom());
});

test('reject incomplete or unredacted evidence with a single private error', async t => {
  const search = await fixture(t);
  const run = await search();
  for (const key of ['imageId', 'receiptId', 'kind', 'stateRoot', 'planRoot', 'resultRoot', 'objectId',
    'match', 'start', 'end', 'excerpt']) {
    await reject(run, x => { delete x.response.hits[0][key]; });
  }
  await reject(run, x => { x.response.hits.pop(); });
  await reject(run, x => { x.response.hits.push(x.response.hits[0]); });
  await reject(run, x => { x.response.requestId = 'private'; });
  await reject(run, x => { x.response.receipts[0].sessionId = 'private'; });
  await reject(run, x => { x.response.hits[0].caller = 'private'; });
  await reject(run, x => { x.pairs[0].bundle = Buffer.from('private incomplete text'); });
  await reject(run, x => { x.pairs[0].image = 'private-path.v5'; });
  await reject(await search('fieldwork', 2, false));
});

test('the file audit and CLI agree on a prefix, a changed line and a broken pin', async t => {
  const search = await fixture(t);
  const { query, response, pairs } = await search();
  const ref = capture(query, response, pairs, sha);
  const original = encode(ref), digest = sha(original).toUpperCase();
  const dir = mkdtempSync(join(tmpdir(), 'sheet-check-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const save = (name, data) => writeFileSync(join(dir, name), data, { flag: 'wx', mode: 0o600 });
  for (const { name, data } of evidenceFiles(ref, pairs)) save(name, data);
  const view = present(ref, 2);
  const run = (name, status, ...extra) => {
    const args = [join(import.meta.dirname, 'check.mjs'), dir, digest, '--top', '2', '--display', join(dir, name)];
    const cli = spawnSync(process.execPath, [...args, ...extra], { encoding: 'utf8' });
    assert.equal(cli.status, status, cli.stderr);
    assert.doesNotMatch(cli.stdout + cli.stderr, /fieldwork|alias|qr_|sha256-|private|交接记录/);
    return cli.stdout;
  };
  const check = (data, display) => audit(data, sha(data), 2, {
    readPairs: () => pairs, readDisplay: () => display, verify: verifyEvidence,
  });
  for (const status of [0, 1]) {
    if (status) view.rows[1].excerpt = 'private replacement';
    const bytes = encode(view), name = status + '.json';
    save(name, bytes);
    const report = await check(original, bytes);
    assert.deepEqual(report, JSON.parse(run(name, status)));
    assert.deepEqual([report.verified, report.hidden, report.rows[1].issue], [3, 2, status ? 'text' : null]);
  }
  // Other verified searches cannot be used to issue this exercise's request.
  assert.equal(run('0.json', 2, '--worksheet'), '');
  assert.equal(run('0.json', 2, '--worksheet', '--worksheet'), '');
  for (const bad of [{ ...ref, extra: 'ignored' }, { ...ref, version: 2 }, { ...ref, pins: [] }])
    await assert.rejects(check(encode(bad), encode(view)));
  ref.pins[0].bundle = ref.pins[1].bundle;
  await assert.rejects(check(encode(ref), encode(view)));
  writeFileSync(join(dir, 'receipt-1.json'), pairs[1].bundle);
  assert.equal(run('0.json', 2), '');
});
