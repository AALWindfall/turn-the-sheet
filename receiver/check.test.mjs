// SPDX-License-Identifier: Apache-2.0
// Run with the original root install only. No new checkout or bundler needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mountKnowledgeImageV5 } from '@knolo/core';
import { inspect, samplePins, ruleRange, caps } from './inspect.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = f => readFileSync(new URL(f, import.meta.url));
const image = read('../files.v5');
const reviewed = read('../receipt-spots.json');
const current = read('current.json');
const retest = read('retest.json');
const samples = [image, reviewed, current, retest];

test('the same query and verified result can stop one brace early', async () => {
  const { comparisons: [a, b], hashes } = await inspect(samples, { sample: true });
  assert.deepEqual(hashes, samplePins);
  assert.deepEqual(JSON.parse(current).receipt.queryResult, JSON.parse(retest).receipt.queryResult);
  assert.deepEqual([a.queryChanged, b.queryChanged], [false, false]);
  assert.deepEqual([a.rule.overlap, b.rule.overlap], [162, 163]);
  assert.ok(a.text.endsWith('}'));
  assert.throws(() => JSON.parse(a.text), SyntaxError);
  assert.equal(b.text, a.text + '}');
  assert.equal(JSON.parse(b.text).id, 'paired-sites/1');
  assert.equal(a.pair, null);
  assert.deepEqual(b.pair, { left: 1, right: 4, site: 1 });
  assert.deepEqual([a.rows[0].missing, b.rows[0].missing], [147, 146]);
  const task = JSON.parse(read('review.json'));
  assert.equal(task.bundleSha256, 'sha256-' + hashes[1]);
  assert.deepEqual(task.need, [{
    objectId: JSON.parse(reviewed).receipt.returned[0].objectId,
    start: ruleRange.start, end: ruleRange.end, byRank: 1,
  }]);
});

test('the original CLI agrees on the two rule checks and the longer card', async () => {
  for (const [name, span, exit] of [
    ['current', ruleRange, 1], ['retest', ruleRange, 0], ['retest', undefined, 1],
  ]) {
    const dest = 'receiver/' + name + '.json';
    const bytes = read(name + '.json');
    const more = span ? [span.entry, span.start, span.end].map(String) : [];
    const run = spawnSync(process.execPath, [
      'proof.mjs', 'coverage', 'files.v5', 'receipt-spots.json', dest, ...more,
    ], { cwd: root, encoding: 'utf8', windowsHide: true });
    assert.equal(run.status, exit, run.stderr);
    const cli = JSON.parse(run.stdout);
    const { comparisons: [result], hashes } = await inspect([image, reviewed, bytes], { span });
    assert.equal(result.covered, exit === 0);
    assert.equal(result.covered, cli.covered);
    assert.deepEqual(cli.citations.map(c => c.bundleSha256), hashes.slice(1).map(h => 'sha256-' + h));
    assert.equal(result.rows[0].position, 1);
    assert.ok(!('text' in result));
    assert.ok(!JSON.stringify(result).includes('paired observation'));
  }
});

test('an unchanged first position is distinct from a changed object or question', async () => {
  const { comparisons: [absent] } = await inspect([image, reviewed, read('../receipt-blank.json')]);
  assert.equal(absent.queryChanged, true);
  assert.equal(absent.rows[0].status, 'absent');
  assert.equal(absent.rows[0].position, null);
  assert.equal(absent.covered, false);
  const { comparisons: [other] } = await inspect([image, reviewed, read('../study/tools-0.2.2.json')]);
  assert.equal(other.queryChanged, true);
  assert.equal(other.covered, true);
});

test('flag a self-comparison even if the same JSON is serialized differently', async () => {
  const compare = async (b) => (await inspect([image, current, b])).comparisons[0];
  assert.equal((await compare(current)).relation, 'identical');
  assert.equal((await compare(Buffer.concat([current, Buffer.from(' ')]))).relation, 'sharedId');
  assert.equal((await compare(retest)).relation, 'differentId');
});

test('do not accept a new sample pin, a damaged image or invalid ranges', async () => {
  const spaced = Buffer.concat([current, Buffer.from(' ')]);
  await assert.rejects(inspect([image, reviewed, spaced, retest], { sample: true }), /pin/);
  const damaged = Buffer.from(image);
  damaged[damaged.length - 1] ^= 1;
  await assert.rejects(inspect([damaged, reviewed, current]));
  await assert.rejects(inspect([image, reviewed, Buffer.alloc(caps.bundle + 1)]), /size/);
  await assert.rejects(inspect([image, reviewed, Buffer.from('{}')]), /format/);
  for (const span of [{ entry: 2, start: 0, end: 1 }, { ...ruleRange, end: 1347 }, { ...ruleRange, end: 1037 }]) {
    await assert.rejects(inspect([image, reviewed, retest], { span }), /range/);
  }
});

test('the reader snapshots the bytes before asynchronous verification', async () => {
  const original = Buffer.from(current);
  const pending = inspect([image, reviewed, original], { span: ruleRange });
  original.fill(0);
  const { comparisons: [result] } = await pending;
  assert.equal(result.rows[0].missing, 1);
});

test('a draft carries the reviewed pin and current requirement, with no probe or question', async () => {
  const example = await inspect(samples, { sample: true });
  const ref = JSON.parse(reviewed).receipt;
  const all = { host: 'mcp', mount: ref.imageId, bundleSha256: 'sha256-' + samplePins[1], limit: 1 };
  assert.deepEqual(example.draft, all);
  const selected = { ...all, need: [{ objectId: ref.returned[0].objectId, start: 1037, end: 1200 }] };
  assert.deepEqual(example.ruleDraft, selected);
  for (const next of [current, retest, read('../receipt-blank.json')]) {
    const full = await inspect([image, reviewed, next]);
    assert.deepEqual(full.draft, all);
    assert.equal(full.ruleDraft, null);
    const rule = await inspect([image, reviewed, next], { span: ruleRange });
    assert.deepEqual(rule.draft, selected);
  }
});

test('the published CLI verifies and cites the two raw files byte for byte', () => {
  const evidence = JSON.parse(read('evidence.json'));
  assert.deepEqual(Object.keys(evidence), ['current.json', 'retest.json']);
  for (const [file, saved] of Object.entries(evidence)) {
    for (const mode of ['verify', 'cite']) {
      const run = spawnSync(process.execPath, [
        'node_modules/@knolo/cli/bin/knolo.mjs', 'receipt', mode, 'receiver/' + file, '--pack', 'files.v5',
      ], { cwd: root, encoding: 'utf8', windowsHide: true });
      assert.equal(run.status, 0, run.stderr);
      assert.deepEqual(JSON.parse(run.stdout), saved[mode]);
    }
  }
});

test('a publisher label on just one side stops the comparison even on the same image', async () => {
  // Synthetic optional metadata for this test only. No registry lookup.
  const add = b => {
    const note = JSON.parse(b);
    note.pack.reference = 'example/worksheet@1.0.0';
    return Buffer.from(JSON.stringify(note));
  };
  await assert.rejects(inspect([image, add(reviewed), retest]), /publisher/);
  await assert.rejects(inspect([image, reviewed, add(retest)]), /publisher/);
  const result = await inspect([image, add(reviewed), add(retest)], { span: ruleRange });
  assert.equal(result.hasPublisher, true);
  assert.ok(result.comparisons[0].covered);
  assert.ok(!JSON.stringify(result).includes('example/worksheet'));
});

test('a byte range may contain one whole multibyte character but cannot cut it', async () => {
  const wide = read('../receipt-unicode.json');
  const [{ objectId, end }] = JSON.parse(wide).receipt.returned;
  const { bytes } = mountKnowledgeImageV5(image).objects.find(o => o.id === objectId);
  const start = bytes.subarray(0, end).findIndex(b => b >= 0xc2);
  assert.ok(start >= 0);
  const n = bytes[start] < 0xe0 ? 2 : bytes[start] < 0xf0 ? 3 : 4;
  const span = { entry: 1, start, end: start + n };
  const result = await inspect([image, wide, wide], { span });
  assert.equal(result.comparisons[0].rows[0].overlap, n);
  for (const part of [{ ...span, start: start + 1 }, { ...span, end: span.end - 1 }]) {
    await assert.rejects(inspect([image, wide, wide], { span: part }), /range/);
  }
});

test('a saved citation selects the exact reviewed file even when another export verifies', async () => {
  const pointer = JSON.parse(read('../evidence.json')).spots.cite;
  const encode = p => Buffer.from(JSON.stringify(p, null, 2));
  const citation = encode(pointer);
  const compare = (raw, bytes) => inspect([image, raw, retest], { citation: bytes });
  assert.equal((await compare(reviewed)).citationChecked, false);
  const attempt = compare(reviewed, citation);
  citation.fill(32);
  const result = await attempt;
  assert.equal(result.citationChecked, true);
  assert.equal(result.draft.bundleSha256, pointer.bundleSha256);
  const reformatted = Buffer.concat([reviewed, Buffer.from(' ')]);
  assert.ok((await compare(reformatted)).draft);
  for (const raw of [reformatted, current, retest]) {
    await assert.rejects(compare(raw, encode(pointer)), /citation/);
  }
  const { pack } = pointer;
  for (const bad of [
    Buffer.from('{'), Buffer.from('null'), Buffer.alloc(caps.citation + 1),
    encode({ ...pointer, sentence: 'A claim' }),
    encode({ ...pointer, version: 'other' }),
    encode({ ...pointer, pack: { ...pack, extra: 1 } }),
    encode({ ...pointer, pack: { ...pack, byteSha256: '0'.repeat(64) } }),
    encode({ ...pointer, pack: { ...pack, stateRoot: 'sha256-' + '0'.repeat(64) } }),
    encode({ ...pointer, pack: { ...pack, reference: 'example/guide@1' } }),
  ]) {
    await assert.rejects(compare(reviewed, bad), /citation/);
  }
});

test('a saved citation includes the optional publisher label exactly when the reviewed file does', async () => {
  const tag = 'example/worksheet@1';
  const mark = raw => {
    const note = JSON.parse(raw);
    note.pack.reference = tag;
    return Buffer.from(JSON.stringify(note));
  };
  const files = [image, mark(reviewed), mark(retest)];
  const first = await inspect(files);
  const { pack } = JSON.parse(files[1]);
  const matches = p => inspect(files, { citation: Buffer.from(JSON.stringify({
    version: 'knolo-verified-answer-v1', bundleSha256: 'sha256-' + first.hashes[1], pack: p,
  })) });
  assert.equal((await matches(pack)).citationChecked, true);
  await assert.rejects(matches({ ...pack, reference: undefined }), /citation/);
  await assert.rejects(matches({ ...pack, reference: 'example/worksheet@2' }), /citation/);
});
