// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { archive } from '../lab-archive.mjs';
import { archiveLimit, readArchive } from './archive.mjs';

const extras = ['README.txt', 'LICENSE', 'NOTICE'];
const sources = Array.from({ length: 8 }, (_, i) => ['pack-' + (i + 1) + '.v5', 'receipt-' + (i + 1) + '.json']);
const map = ['capture.json', 'display.json', 'paired.json', 'first.json', ...sources.flat(), ...extras];
const hit = ['stdout.json', 'image.v5', 'receipt.json', ...extras];
const files = names => names.map((name, i) => ({
  name, data: i ? Uint8Array.of(i, 0, 255, 0x50, 0x4b, 3, 4) : new Uint8Array(),
}));
const pack = async (names, kind = 'map') => new Uint8Array(await archive(files(names), kind).arrayBuffer());
const reject = (data, kind) => assert.rejects(readArchive(data, kind),
  { name: 'Error', message: 'Invalid Turn the Sheet ZIP.' });

test('read an independent 1.12.0 STORE fixture without interpreting the payload', async () => {
  // Produced by 1.12.0 lab-archive.mjs with a three-byte capture.json.
  const zip = Buffer.from(
    '504b0304140000000000000021006655be6d03000000030000000c000000636170747572652e6a736f6e00ff41' +
    '504b01021400140000000000000021006655be6d03000000030000000c0000000000000000000000000000000000' +
    '636170747572652e6a736f6e504b050600000000010001003a0000002d0000000000', 'hex');
  assert.deepEqual(await readArchive(zip), new Map([['capture.json', Uint8Array.of(0, 255, 65)]]));
});

test('both export types preserve order and bytes from just the selected range', async () => {
  for (const [kind, names] of [['map', map], ['hit', hit]]) {
    const zip = await pack(names, kind);
    const padded = new Uint8Array(zip.length + 9).fill(255);
    padded.set(zip, 3);
    const pending = readArchive(padded.subarray(3, -6), kind);
    padded.fill(0);
    assert.deepEqual([...(await pending)], files(names).map(({ name, data }) => [name, data]));
    await reject(zip, kind === 'map' ? 'hit' : 'map');
  }
});

test('reject other formats and invalid inputs with the same private error', async () => {
  const zip = await pack(['LICENSE']);
  for (const kind of ['lab', 'quote', 'other', null, 1]) await reject(zip, kind);
  for (const input of [null, {}, 'private text', zip.buffer, new Uint16Array(10),
    await pack(['image.v5'], 'lab'), await pack(['evidence.json'], 'quote'),
    new Uint8Array(archiveLimit + 1)]) await reject(input);
});

test('reject even one changed byte in headers, content, directory or footer', async () => {
  const zip = await pack(['pack-1.v5', 'pack-2.v5']);
  for (let i = 0; i < zip.length; i++) {
    const changed = zip.slice();
    changed[i] ^= 1;
    await reject(changed);
    await reject(zip.subarray(0, i));
  }
  await reject(Uint8Array.of(0, ...zip));
  await reject(Uint8Array.of(...zip, 0));
  await reject(Uint8Array.of(...zip, ...zip));
});

test('reject duplicate, unknown and path names even when both headers agree', async () => {
  const original = Buffer.from(await pack(['pack-1.v5', 'pack-2.v5']));
  const first = original.indexOf('pack-2.v5');
  const last = original.lastIndexOf('pack-2.v5');
  assert.ok(first > 0 && last > first);
  for (const name of ['pack-1.v5', 'pack-9.v5', '../xxx.v5', '..\\xxx.v5', '/other.v5', 'pack-2\0v5']) {
    const changed = Buffer.from(original);
    for (const at of [first, last]) assert.equal(changed.write(name, at), 9);
    await reject(changed);
  }
});

test('allow the writer to finish a full 16 MiB export including its directory', async () => {
  const entries = files(map);
  const used = entries.slice(0, -1).reduce((n, f) => n + 30 + f.name.length + f.data.length, 0);
  const size = 16 * 1024 * 1024 - used;
  entries.at(-1).data = new Uint8Array(size);
  const zip = archive(entries, 'map');
  assert.ok(zip.size > 16 * 1024 * 1024 && zip.size <= archiveLimit);
  assert.equal((await readArchive(new Uint8Array(await zip.arrayBuffer()))).get('NOTICE').length, size);
});
