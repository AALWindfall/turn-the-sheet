// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { archive } from '../lab-archive.mjs';
import { encode, evidenceFiles, parse } from './files.mjs';
import { checkArchive, checkInputs } from './input.mjs';
import { verifyEvidence } from './evidence.mjs';
import { present } from './map.mjs';
import { parseReference, referenceCode } from './reference.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url));
const digest = input => createHash('sha256').update(input).digest('hex');
const samples = JSON.parse(read('offline/classroom.json'));
const bytes = value => new TextEncoder().encode(value);
const zip = async files => new Uint8Array(await archive(files, 'map').arrayBuffer());
function material(index) {
  const { capture, display, receipts } = samples[index];
  const pairs = receipts.map(note => ({
    image: read(note.receipt.imageId === 'skills' ? 'windows.v5' : 'files.v5'),
    bundle: encode(note),
  }));
  const files = evidenceFiles(capture, pairs);
  files.push({ name: 'display.json', data: encode(display) });
  return { files, capture, options: { digest: digest(files[0].data), top: 2, lesson: true } };
}

test('the saved reference transcribes the scope, explicit limit and digest independently', () => {
  const hash = 'aB'.repeat(32);
  assert.deepEqual(parseReference(hash), { digest: hash.toLowerCase() });
  for (const lesson of [false, true]) {
    for (const top of [undefined, 1, 2, 6, 999, 1000]) {
      const code = referenceCode(hash, top, lesson);
      const scope = lesson ? 'worksheet' : 'delivery';
      assert.equal(code, [scope, top ?? 'all', hash.toLowerCase()].join(':'));
      assert.deepEqual(parseReference(code), { digest: hash.toLowerCase(), top, scope });
    }
  }
  for (const count of [0, 1.2, 1001, -1, '02', '2', null, NaN, 'all']) assert.throws(() => referenceCode(hash, count));
  for (const text of [undefined, '', hash + '\n', hash + 'a', hash.slice(1), hash + ':2', 'delivery:' + hash,
    'worksheet:0:' + hash, 'worksheet:01:' + hash, 'worksheet:1001:' + hash, 'unknown:1:' + hash,
    'worksheet:2:' + hash + ':all', 'worksheet:2:' + hash + ' --top 2', 'delivery:all:' + 'z'.repeat(64),
    'node review.mjs file.zip ' + hash, 'delivery:\nall:' + hash]) assert.equal(parseReference(text), null);
});

test('a ZIP never chooses its own digest, row count or worksheet task', async () => {
  const { files, capture, options } = material(0);
  // A complete alternative view and instructions accompany the short display.
  files.push({ name: 'paired.json', data: encode(present(capture)) },
    { name: 'README.txt', data: bytes(referenceCode(options.digest, 4, true)) });
  const data = await zip(files);
  const check = options => checkArchive(data, options, verifyEvidence, () => {});
  const report = await check(options);
  assert.deepEqual(report.request, { state: 'missed', bytes: 0 });
  assert.equal(report.delivery.ok, true);
  assert.deepEqual(await check({ digest: options.digest, top: 2 }), report.delivery);
  assert.equal((await check({ ...options, top: undefined })).request, null);
  const mismatch = await check({ ...options, top: 4 });
  assert.equal(mismatch.request, null);
  assert.deepEqual(mismatch.delivery.rows.slice(-2).map(r => r.issue), ['missing', 'missing']);
  files.find(f => f.name === 'display.json').data = encode(present(capture));
  const full = await zip(files);
  const extra = await checkArchive(full, options, verifyEvidence, () => {});
  assert.equal(extra.request, null);
  assert.deepEqual([extra.delivery.expected, extra.delivery.printed], [2, 4]);
  for (const top of [4, 6, undefined]) {
    const again = await checkArchive(full, { ...options, top }, verifyEvidence, () => {});
    assert.equal(again.request.state, 'ask');
  }
});

test('one interpretation for the selected bytes and for the entire ZIP, with no fallback on failure', async () => {
  for (const [i, state] of ['missed', 'ask', 'short'].entries()) {
    const { files, options } = material(i);
    const selected = new Map(files.map(f => [f.name, f.data]));
    const reads = [];
    const result = await checkInputs(name => {
      reads.push(name);
      return selected.get(name);
    }, options, verifyEvidence, () => {}, selected.keys());
    assert.deepEqual(await checkArchive(await zip(files), options, verifyEvidence, () => {}), result);
    assert.deepEqual(reads, [...selected.keys()]);
    assert.equal(result.request.state, state);
    assert.equal(result.delivery.matched, 2);
    assert.equal(result.ok, state === 'ask');
    assert.equal(Object.hasOwn(result.request, 'simulated'), false);
    assert.doesNotMatch(JSON.stringify(result), /qr_|sha256-|paired observation|4 15 0 124/);
  }
});

test('selected numbered files correspond exactly to the recorded sources', async () => {
  const { files, options } = material(1);
  const selected = new Map(files.map(f => [f.name, f.data]));
  const check = extra => checkInputs(name => selected.get(name), options, verifyEvidence, () => {},
    [...selected.keys(), extra]);
  for (const name of ['pack-0.v5', 'receipt-01.json', 'pack-3.v5', 'PACK-2.v5', 'receipt-1.json']) {
    await assert.rejects(check(name));
  }
  assert.equal((await check('README.txt')).ok, true);
});

test('input hints give a stage and a source number without a name, query or caller', async () => {
  const { files, options } = material(1);
  const changed = (name, data) => files.map(f => f.name === name ? { name, data } : f);
  const no = name => files.filter(f => f.name !== name);
  const privateNote = parse(files[4].data);
  privateNote.receipt.caller = 'PRIVATE-CALLER';
  const wrongImage = new Uint8Array(files[1].data);
  wrongImage[12] ^= 1;
  const cases = [
    ['archive', undefined, bytes('PRIVATE-ARCHIVE')],
    ['original', undefined, await zip(no('capture.json'))],
    ['digest', undefined, await zip(changed('capture.json', bytes('PRIVATE-QUERY')))],
    ['extra', undefined, await zip([...files, { name: 'pack-3.v5', data: wrongImage }])],
    ['image', 2, await zip(no('pack-2.v5'))],
    ['bundle', 1, await zip(no('receipt-1.json'))],
    ['bundle-json', 1, await zip(changed('receipt-1.json', bytes('PRIVATE-RECEIPT')))],
    ['redact', 2, await zip(changed('receipt-2.json', encode(privateNote)))],
    ['pair', 1, await zip(changed('pack-1.v5', wrongImage))],
    ['display', undefined, await zip(no('display.json'))],
    ['display-json', undefined, await zip(changed('display.json', bytes('{"a":"PRIVATE","a":1}')))],
    ['display-json', undefined, await zip(changed('display.json', bytes('\ufeff{"a":"PRIVATE"}')))],
  ];
  for (const [code, source, packet] of cases) {
    let hint;
    await assert.rejects(checkArchive(packet, options, verifyEvidence, (...args) => { hint = args; }));
    assert.deepEqual([hint[1], hint[2]], [code, source]);
    assert.doesNotMatch(hint[0], /PRIVATE|qr_|paired observation|[0-9a-f]{64}/);
  }
});
