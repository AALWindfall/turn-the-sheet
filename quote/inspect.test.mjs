// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import * as core from '@knolo/core';
import { KnoloOpenClawService } from '@knolo/tools';
import { runReceiptCli } from '../node_modules/@knolo/cli/bin/receipt.mjs';
import { archive } from '../lab-archive.mjs';
import { archiveLimit } from '../receipt-map/archive.mjs';
import { encode, parse } from '../receipt-map/files.mjs';
import { checkQuote, checkQuoteArchive } from './inspect.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const annual = 'Annual enterprise refunds are available within 30 days.';
const edited = annual.replace('30', '14');
const change = (input, fields) => ({ ...input, stdout: encode({ ...parse(input.stdout), ...fields }) });
const diagnose = input => checkQuote(input).issue;

async function hitZip({ stdout, image, bundle }, omit) {
  const files = [
    { name: 'stdout.json', data: stdout }, { name: 'image.v5', data: image },
    { name: 'receipt.json', data: bundle },
    ...['LICENSE', 'NOTICE', 'README.txt'].map(name => ({ name, data: Buffer.from('private-note') })),
  ];
  return new Uint8Array(await archive(files.filter(x => x.name !== omit), 'hit').arrayBuffer());
}

async function fixture(t, chunks = [annual, 'Monthly plans within 14 days.'], maxExcerptBytes = 1024, query = 'enterprise refunds') {
  const dir = mkdtempSync(join(tmpdir(), 'sheet-quote-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const write = (name, data) => {
    const path = join(dir, name);
    writeFileSync(path, data, { flag: 'wx', mode: 0o600 });
    return path;
  };
  const principal = 'mcp:reader';
  const policy = { version: 1, default: 'deny',
    rules: ['query', 'read'].map(action => ({ effect: 'allow', action, principal, kind: 'chunk' })) };
  const policyPath = write('policy.json', encode(policy));
  const build = texts => core.createKnowledgeImageV5({ policy, objects: texts.map((text, i) =>
    ({ kind: 'chunk', meta: { section: String(i) }, bytes: Buffer.from(text) })) }).bytes;
  const image = build(chunks);
  const images = [build(['Gardening notes']), image, image];
  const mounts = images.map((bytes, i) => ({
    id: ['other', 'policy', 'alias'][i], path: write(i + '.v5', bytes), policyPath, principal,
    agents: ['mcp'], sha256: sha(bytes), stateRoot: core.mountKnowledgeImageV5(bytes).stateRoot,
  }));
  const service = await KnoloOpenClawService.create({ mounts, auditDir: dir, grokHome: dir, maxExcerptBytes });
  const result = await service.search({ query, limit: 4 }, { agentId: 'mcp' });
  const hit = result.hits.find(h => h.imageId === 'policy');
  const inputs = [];
  for (const [i, { receiptId }] of result.receipts.entries()) {
    const args = ['export', receiptId, '--audit-dir', dir, '--policy', policyPath, '--redact'];
    const bundle = encode(await runReceiptCli(args, { core, print() {} }));
    const stdout = encode({ modelCalled: false, tools: ['knolo_search'], excerpt: hit.excerpt, receiptId });
    inputs.push({ image: images[i], bundle, stdout });
  }
  return { inputs, hit, write, mounts, dir, config: { auditDir: dir, mounts, agentId: 'mcp' } };
}

test('a second valid pair cannot stand in for a previously reviewed ZIP', async t => {
  const { inputs: [empty, a, b], write } = await fixture(t);
  const prior = await hitZip(a);
  const current = { ...a, stdout: Buffer.from(Buffer.from(a.stdout).toString().replace(/\n$/, '\r\n')) };
  const receipt = { ...a, bundle: Buffer.concat([a.bundle, Buffer.from(' ')]) };
  const saved = write('private-note-A.zip', prior);
  for (const [name, input, reference, matched, priorMatched, equal] of [
    ['same', a, prior, true, true, [true, true, true]],
    ['mixed', { ...a, bundle: b.bundle }, prior, false, true, [true, true, false]],
    ['replaced', b, prior, true, true, [false, true, false]],
    ['ending', current, prior, true, true, [false, true, true]],
    ['spacing', receipt, prior, true, true, [true, true, false]],
    ['empty', empty, prior, false, true, [false, false, false]],
    ['same-wrong', empty, await hitZip(empty), false, false, [true, true, true]],
    ['prior-wrong', a, await hitZip(empty), true, false, [false, false, false]],
  ]) {
    const bytes = await hitZip(input);
    const result = await checkQuoteArchive(bytes, () => {}, reference);
    assert.equal(result.matched, matched, name);
    assert.deepEqual(result.reviewed, {
      pairMatched: priorMatched, sameOutput: equal[0], sameImage: equal[1], sameReceipt: equal[2],
    }, name);
    assert.equal(result.ok, name === 'same', name);
    assert.doesNotMatch(JSON.stringify(result), /private-|qr_|enterprise refunds|sha256-/);
    const path = write(name + '.zip', bytes);
    const original = reference === prior ? saved : write('prior-' + name + '.zip', reference);
    const cli = spawnSync(process.execPath, [join(import.meta.dirname, 'check.mjs'), path, '--against', original],
      { windowsHide: true, encoding: 'utf8', timeout: 30000 });
    assert.equal(cli.status, result.ok ? 0 : 1, cli.stderr);
    assert.deepEqual(JSON.parse(cli.stdout), result);
  }
  const privateBundle = parse(a.bundle);
  privateBundle.receipt.caller = 'private-note';
  for (const wrong of [prior.slice(1), null, await hitZip({ ...a, bundle: encode(privateBundle) })]) {
    let last;
    await assert.rejects(checkQuoteArchive(prior, (...args) => { last = args; }, wrong));
    assert.equal(last[1], 'reviewed');
    assert.doesNotMatch(last[0], /private-note|qr_|enterprise refunds|sha256-/);
  }
});

test('a single-hit ZIP uses exactly the same evidence checks as separate files', async t => {
  const { inputs: [other, input, alias], hit } = await fixture(t);
  const full = { ...input, stdout: encode(hit) };
  for (const pair of [full, change(full, { excerpt: edited }), { ...alias, stdout: full.stdout }, other]) {
    assert.deepEqual(await checkQuoteArchive(await hitZip(pair)), checkQuote(pair));
  }
  const zip = await hitZip(full);
  const broken = zip.slice();
  broken[42] ^= 1;
  const mapZip = archive([{ name: 'capture.json', data: encode({}) }], 'map');
  for (const [bytes, expected] of [
    [broken, 'archive'], [new Uint8Array(archiveLimit + 1), 'archive'],
    [new Uint8Array(await mapZip.arrayBuffer()), 'archive'],
    [await hitZip(full, 'stdout.json'), 'archive'], [await hitZip(full, 'NOTICE'), 'archive'],
    [await hitZip({ ...full, stdout: encode([hit]) }), 'multiple'],
    [await hitZip({ ...full, stdout: Buffer.alloc(4 * 1024 * 1024 + 1) }), 'stdout'],
    [await hitZip({ ...full, image: other.image }), 'receipt'],
    [await hitZip({ ...full, bundle: encode({ redacted: null }) }), 'receipt'],
  ]) {
    let stage;
    await assert.rejects(checkQuoteArchive(bytes, (_, key) => { stage = key; }));
    assert.equal(stage, expected);
  }
});

test('unredacted query exports give a safe, actionable diagnostic in both input modes', async t => {
  const { inputs: [, input], hit, dir, mounts, write } = await fixture(t);
  const args = ['export', hit.receiptId, '--audit-dir', dir, '--policy', mounts[1].policyPath];
  const raw = await runReceiptCli(args, { core, print() {} });
  assert.ok(Object.hasOwn(raw.receipt, 'caller'));
  const unredacted = { ...input, bundle: encode(raw) };
  const script = join(import.meta.dirname, 'check.mjs');
  const expected = checkQuote(input);
  for (const [label, pair, code] of [
    ['same', input, 0], ['edit', change(input, { excerpt: edited }), 1],
    ['raw', unredacted, 2], ['fake', { ...input, bundle: encode({ ...raw, redacted: { caller: true } }) }, 2],
  ]) {
    const base = 'private-' + label;
    const zip = write(base + '.zip', await hitZip(pair));
    const files = [write(base + '.json', pair.stdout), write(base + '.v5', pair.image), write(base + '.receipt', pair.bundle)];
    for (const args of [[zip], files]) {
      const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 15000, windowsHide: true });
      assert.equal(result.status, code, result.stderr);
      assert.doesNotMatch(result.stdout + result.stderr, /private-|qr_|sha256-|Annual|refunds|reader|sheet-quote-/);
      if (code === 2) {
        assert.equal(result.stdout, '');
        assert.match(result.stderr, /knolo receipt export PRINTED_ID .* --redact/);
      } else if (code === 1) assert.equal(JSON.parse(result.stdout).issue, 'different-text');
      else assert.deepEqual(JSON.parse(result.stdout), expected);
    }
  }
});

test('a UTF-8 file signature can precede JSON, never strip it from the excerpt', async t => {
  const { inputs: [, input] } = await fixture(t);
  const signature = Buffer.from([0xef, 0xbb, 0xbf]);
  const marked = { ...input, stdout: Buffer.concat([signature, input.stdout]) };
  assert.deepEqual(checkQuote(marked), checkQuote(input));
  assert.equal(diagnose(change(input, { excerpt: '\ufeff' + annual })), 'different-text');
  assert.throws(() => checkQuote({ ...input, stdout: Buffer.from(annual, 'utf16le') }));
});

test('the local config checks the printed ID and its pinned mount without writing an export', async t => {
  const { inputs: [wrong, good, alias], config, mounts, dir, write, hit } = await fixture(t);
  let n = 0;
  const run = (bytes, cfg, status) => {
    const host = write('private-host-' + ++n, bytes);
    const file = write('private-config-' + n, Buffer.isBuffer(cfg) ? cfg : encode(cfg));
    const before = readdirSync(dir).sort();
    const r = spawnSync(process.execPath, [join(import.meta.dirname, 'check.mjs'), host, '--config', file],
      { encoding: 'utf8', timeout: 15000, windowsHide: true });
    assert.equal(r.status, status, r.stderr);
    assert.doesNotMatch(r.stdout + r.stderr, /private-|refunds|qr_|sha256-|Annual|Monthly|sheet-quote-/);
    assert.deepEqual(readdirSync(dir).sort(), before);
    if (status === 2) return assert.equal(r.stdout, '');
    return JSON.parse(r.stdout);
  };
  assert.deepEqual(run(good.stdout, config, 0), checkQuote(good));
  const bom = Buffer.from([0xef, 0xbb, 0xbf]);
  assert.deepEqual(run(good.stdout, Buffer.concat([bom, encode(config)]), 0), checkQuote(good));
  run(good.stdout, Buffer.concat([bom, bom, encode(config)]), 2);
  const withTimeout = timeoutMs => ({ ...config,
    autoRebuild: { command: 'never-execute-this-command', args: ['--fixture'], timeoutMs } });
  for (const ms of [1, 60_000, 600_000]) assert.deepEqual(run(good.stdout, withTimeout(ms), 0), checkQuote(good));
  for (const ms of [0, 600_001, '60000']) run(good.stdout, withTimeout(ms), 2);
  run(good.stdout, { ...config, autoRebuild: { timeoutMs: 1 } }, 2);
  run(good.stdout, { ...config, mounts: [mounts[1], { ...mounts[0], id: '..' }] }, 2);
  assert.deepEqual(run(encode(hit), config, 0), checkQuote({ ...good, stdout: encode(hit) }));
  assert.deepEqual(run(alias.stdout, config, 0), checkQuote(alias));
  assert.equal(run(wrong.stdout, config, 1).issue, 'empty-receipt');
  assert.equal(run(change(good, { excerpt: edited }).stdout, config, 1).difference.offset, annual.indexOf('30'));
  run(change(good, { receiptId: '../another' }).stdout, config, 2);
  run(change(good, { receiptId: 'qr_' + '0'.repeat(24) }).stdout, config, 2);
  // Same bytes at a different mount cannot stand in for a missing source.
  run(good.stdout, { ...config, mounts: [mounts[0], mounts[2]] }, 2);
  run(good.stdout, { ...config, mounts: [...mounts, mounts[1]] }, 2);
  run(good.stdout, { ...config, agentId: 'someone-else' }, 2);
  for (const changes of [
    { stateRoot: mounts[0].stateRoot }, { sha256: mounts[0].sha256 }, { principal: 'another-reader' },
    { agents: ['someone-else'] }, { path: mounts[0].path }, { policyPath: 'relative.json' },
  ]) run(good.stdout, { ...config, mounts: [{ ...mounts[1], ...changes }] }, 2);
  const path = join(dir, hit.receiptId + '.json');
  const record = parse(readFileSync(path));
  // This field would be dropped by caller redaction. Check the raw record too.
  record.recordDigest = 'sha256-' + '0'.repeat(64);
  writeFileSync(path, encode(record));
  run(good.stdout, config, 2);
});

test('native smoke output, a zero-hit first source and a second mount of the same image', async t => {
  const { inputs: [wrong, good, alias], hit } = await fixture(t);
  assert.deepEqual(checkQuote(good), {
    scope: 'one-excerpt', verified: 1, hits: 1, matched: true, issue: null, within: 1, bytes: 55,
    location: 'absent',
  });
  const quoteCheck = { originalMatches: true, imageVerified: true, editedQuote: edited, editedMatches: false };
  assert.equal(diagnose(change(wrong, { quoteCheck })), 'empty-receipt');
  assert.equal(diagnose(change(good, { quoteCheck, excerpt: edited })), 'different-text');
  assert.equal(diagnose(change(good, { excerpt: annual.slice(0, -1) })), 'different-text');
  assert.equal(diagnose({ ...alias, stdout: good.stdout }), 'different-receipt');
  assert.equal(diagnose(change(good, { imageId: 'alias' })), 'different-source');
  assert.equal(diagnose(change(good, { objectId: 'sha256-' + 'f'.repeat(64) })), 'different-object');
  assert.equal(diagnose(change(good, { start: 0, end: 54 })), 'different-range');
  const { objectId, start, end, imageId, receiptId, excerpt } = hit;
  assert.equal(diagnose({ ...good, stdout: encode({ objectId, start, end, imageId, receiptId, excerpt }) }), null);
  assert.equal(diagnose({ ...good, stdout: encode({ receiptId, excerpt }) }), null);
});

test('preserve partial fallback and explicit OR when a host emits the entire hit', async t => {
  for (const [query, mode] of [['enterprise basil', 'partial'], ['enterprise OR basil', 'any']]) {
    const { inputs: [, input], hit } = await fixture(t, [annual], 1024, query);
    assert.equal(hit.match, mode);
    assert.equal(checkQuote({ ...input, stdout: encode(hit) }).matched, true);
    assert.equal(diagnose(change(input, { match: 'all' })), 'different-mode');
  }
});

test('the complete MCP hit checks all five location fields, roots and match mode', async t => {
  const { inputs: [, input], hit } = await fixture(t);
  const full = { ...input, stdout: encode(hit) };
  const result = checkQuote(full);
  assert.equal(result.matched, true);
  assert.equal(result.location, 'complete');
  const wrong = 'sha256-' + 'f'.repeat(64);
  for (const [key, value, issue] of [
    ['stateRoot', wrong, 'different-state'], ['planRoot', wrong, 'different-plan'],
    ['resultRoot', wrong, 'different-result'], ['match', 'none', 'different-mode'],
    ['start', 1, 'different-range'], ['end', 56, 'different-range'],
    ['objectId', wrong, 'different-object'], ['imageId', 'alias', 'different-source'],
  ]) assert.equal(diagnose(change(full, { [key]: value })), issue, key);
  const minimal = change(input, { stateRoot: hit.stateRoot });
  assert.equal(checkQuote(minimal).location, 'partial');
  assert.equal(diagnose(change(minimal, { stateRoot: wrong })), 'different-state');
  for (const fields of [{ kind: 'file' }, { objectId: 1 }, { planRoot: 'a' }, { match: 'inexact' }]) {
    assert.throws(() => checkQuote(change(full, fields)));
  }
});

test('report the first differing byte only for a single candidate, without quoting it', async t => {
  const { inputs: [, input] } = await fixture(t);
  assert.deepEqual(checkQuote(change(input, { excerpt: edited })).difference, {
    offset: annual.indexOf('30'), returnedBytes: 55, printedBytes: 55,
  });
  const prefix = checkQuote(change(input, { excerpt: annual.slice(0, -1) }));
  assert.deepEqual(prefix.difference, { offset: 54, returnedBytes: 55, printedBytes: 54 });
  const many = await fixture(t, [annual + ' East', annual + ' West']);
  assert.equal(checkQuote(change(many.inputs[1], { excerpt: edited })).difference, undefined);
});

test('two equal returned excerpts require a printed object ID', async t => {
  const { inputs: [, input], hit } = await fixture(t, [annual + ' North', annual + ' South'], 55);
  assert.equal(hit.excerpt, annual);
  assert.equal(diagnose(input), 'ambiguous');
  assert.equal(diagnose(change(input, { objectId: hit.objectId })), null);
});

test('match UTF-8 bytes, not JS string length or normalized text', async t => {
  const { inputs: [, input], hit } = await fixture(t, ['enterprise refunds 交接 café 🐟']);
  assert.equal(checkQuote(input).bytes, Buffer.byteLength(hit.excerpt));
  assert.equal(diagnose(change(input, { excerpt: hit.excerpt.normalize('NFD') })), 'different-text');
  assert.equal(diagnose(change(input, { start: 0, end: hit.excerpt.length })), 'different-range');
});

test('reject broken evidence and incomplete or duplicate display fields', async t => {
  const { inputs: [other, input], hit } = await fixture(t);
  assert.throws(() => checkQuote({ ...input, image: other.image }));
  for (const fields of [{ excerpt: '' }, { receiptId: '' }, { start: 0 }, { end: 55 }, { query: 'unverified' }]) {
    assert.throws(() => checkQuote(change(input, fields)));
  }
  const duplicate = '{"receiptId":"' + hit.receiptId + '","excerpt":"A","\\u0065xcerpt":"B"}';
  assert.throws(() => checkQuote({ ...input, stdout: Buffer.from(duplicate) }));
  for (const change of [
    b => { delete b.redacted; }, b => { b.receipt.returned = []; },
    b => { b.receipt.returned[0].start = 1; }, b => { b.receipt.returned[0].end += 1; },
  ]) {
    const bundle = parse(input.bundle);
    change(bundle);
    assert.throws(() => checkQuote({ ...input, bundle: encode(bundle) }));
  }
});

test('CLI distinguishes matches, quote mismatches and unreadable evidence without echoing private data', async t => {
  const { inputs: [other, input], write } = await fixture(t);
  let n = 0;
  const cli = ({ stdout, image, bundle }, expected) => {
    const files = [stdout, image, bundle].map(bytes => write('private-' + ++n, bytes));
    const result = spawnSync(process.execPath, [join(import.meta.dirname, 'check.mjs'), ...files],
      { encoding: 'utf8', timeout: 15000, windowsHide: true });
    assert.equal(result.status, expected, result.stderr);
    assert.doesNotMatch(result.stdout + result.stderr, /private-|refunds|qr_|sha256-|Annual|Monthly/);
    if (expected === 2) return assert.equal(result.stdout, '');
    return JSON.parse(result.stdout);
  };
  assert.equal(cli(input, 0).matched, true);
  assert.equal(cli(other, 1).issue, 'empty-receipt');
  assert.equal(cli(change(input, { excerpt: edited }), 1).issue, 'different-text');
  cli({ ...input, image: other.image }, 2);
  cli({ ...input, stdout: Buffer.from('private-not-json') }, 2);
});
