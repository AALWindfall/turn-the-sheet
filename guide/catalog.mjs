// SPDX-License-Identifier: Apache-2.0
// Build labels around the original UTF-8 exports. Never put stored verdicts
// in the HTML. Recover each SDK's bytes using the same manifest as its replay.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { records, python } from '../quote/data.mjs';
import { encode } from '../receipt-map/files.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url));
const text = bytes => new TextDecoder('utf8', { fatal: true, ignoreBOM: true }).decode(bytes);
const json = file => JSON.parse(read(file));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

const groups = {
  worksheet: ['盲文练习', 'Worksheet', 9],
  receiver: ['少一个字节', 'One byte short', 2],
  js: ['OpenAI Agents JS', 'OpenAI Agents JS', 10],
  python: ['微软 Python 示例', 'Microsoft Python', 10],
  windows: ['Windows 示例', 'Windows example', 24],
  classroom: ['课堂交付', 'Classroom', 6],
};
const sources = {
  slate: ['files.v5', '盲文练习', 'Worksheet'],
  skills: ['windows.v5', 'Windows', 'Windows'],
  'support-policy': ['quote/support-policy.v5', '退款政策', 'Refund policy'],
  trialatlas: ['trialatlas.v5', 'TrialAtlas', 'TrialAtlas'],
};

export function catalog() {
  const images = Object.fromEntries(Object.entries(sources).map(([k, [file]]) => [k, read(file)]));
  const rows = [];
  function include(group, file, raw, key = '', context = [file, file], printedId) {
    const item = JSON.parse(raw);
    assert.deepEqual(item.redacted, { caller: true });
    const { receipt: r } = item;
    const { receiptId: id, imageId: source, hitCount: hits, query } = r;
    assert.ok(!('caller' in r) && hits === r.returned.length);
    assert.match(id, /^qr_[a-f0-9]{24}$/);
    assert.equal(r.byteSha256, sha(images[source]));
    const [zh, en] = groups[group];
    const [image, nameZh, nameEn] = sources[source];
    const printed = printedId === undefined ? null : id === printedId;
    const parts = [context, [nameZh, nameEn]];
    if (printed !== null) parts.push(printed ? ['程序打印此编号', 'Printed ID'] :
      ['同次检索的另一张回执', 'Other receipt in the run']);
    const where = n => parts.map(p => p[n]).join(' · ');
    rows.push({ group, zh, en, key, file, id, digest: sha(raw), whereZh: where(0), whereEn: where(1),
      query, hits, source, raw, image, printed });
  }

  for (const { filename } of Object.values(json('evidence.json'))) {
    assert.match(filename, /^receipt-[a-z]+\.json$/);
    include('worksheet', filename, text(read(filename)));
  }
  for (const name of ['current.json', 'retest.json']) {
    const file = 'receiver/' + name;
    include('receiver', file, text(read(file)));
  }
  for (const [host, file, recording] of [['js', 'quote/recording.json', records],
    ['python', 'quote/framework.json', python]]) {
    for (const [key, bytes] of recording.files) {
      if (!key.endsWith('.receipt.json')) continue;
      const [order, revision] = key.split('/');
      const run = revision === 'main' ? ['原示例', 'Original'] : Array(2).fill('#' + revision.slice(2));
      const label = {
        'policy-first': ['政策在前', 'Policy first'],
        'policy-only': ['只查政策', 'Policy only'],
        'windows-first': ['Windows 在前', 'Windows first'],
      }[order];
      const stdout = text(recording.files.get(order + '/' + revision + '/stdout.json'));
      include(host, file, text(bytes), key, run.map((part, i) => part + ' · ' + label[i]), JSON.parse(stdout).receiptId);
    }
  }
  const windows = 'receipt-map/recording.json';
  for (const [i, item] of json(windows).cases.entries()) {
    for (const mode of ['before', 'after']) {
      const first = item.mounts[0] === 'trialatlas' ? 'TrialAtlas' : 'Windows';
      const order = mode === 'before' ? [first + ' 在前', first + ' first'] : ['#4166 · 单包', '#4166 · One pack'];
      for (const [j, info] of item[mode].receipts.entries()) {
        include('windows', windows, info.raw, 'cases[' + i + '].' + mode + '.receipts[' + j + '].raw',
          order, item[mode].stdout.receiptId);
      }
    }
  }
  const lessons = 'offline/classroom.json';
  for (const [i, lesson] of json(lessons).entries()) {
    for (const [j, note] of lesson.receipts.entries()) {
      const count = lesson.display.rows.filter(row => row.receiptId === note.receipt.receiptId).length;
      include('classroom', lessons, text(encode(note)), '[' + i + '].receipts[' + j + ']',
        ['第 ' + (i + 1) + ' 组 · 交付 ' + count + ' 条', 'Run ' + (i + 1) + ' · ' + count + ' delivered']);
    }
  }
  assert.equal(rows.length, 61);
  assert.equal(new Set(rows.map(r => r.id)).size, rows.length);
  for (const [name, [, , size]] of Object.entries(groups)) assert.equal(rows.filter(r => r.group === name).length, size);
  return { rows, images };
}
