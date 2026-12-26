// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readReport, cardKeys } from './report.mjs';
import { saveCheck } from './slate.mjs';
import {
  RowError,
  parseRow,
  sites,
  textRow,
  symbols,
  mirror,
  transform,
  plan,
  check,
  describe,
  layouts,
} from './slate.mjs';

const example = { front: '1 24 0 145', back: '124 0 12 4', dots: 6, order: 'scan' };
const ambiguous = { ...example, back: '4 15 0 124', order: 'unknown' };
const checkError = (f, code, at) =>
  assert.throws(f, (e) => e instanceof RowError && e.code === code && (at === undefined || e.at === at));

test('the same count can hide one missing mark and one extra mark', () => {
  const a = describe(example);
  assert.equal(a.outcome, 'different');
  assert.equal(a.targetBackLeftToRight, '124 0 15 4');
  assert.equal(a.targetBackRightToLeft, '4 15 0 124');
  const x = a.interpretations[0];
  assert.equal(x.actualCount, 6);
  assert.equal(x.targetCount, 6);
  assert.equal(x.reconstructedFront, '1 45 0 145');
  assert.deepEqual(x.differences, [
    { type: 'extra', backCell: 3, backSite: 2, frontCell: 2, frontDot: 5, inputCell: 3 },
    { type: 'missing', backCell: 3, backSite: 5, frontCell: 2, frontDot: 2, inputCell: 3 },
  ]);
});
test('a scan and a punch log are not interchangeable', () => {
  const r = check(ambiguous);
  assert.equal(r.outcome, 'askOrder');
  assert.deepEqual(
    r.readings.map((x) => x.match),
    [false, true]
  );
  assert.deepEqual(r.readings[0].fits, ['columnsOnly']);
  assert.deepEqual(r.readings[1].fits, ['turn']);
  assert.equal(check({ ...ambiguous, order: 'scan' }).outcome, 'different');
  assert.equal(check({ ...ambiguous, order: 'punch' }).outcome, 'match');
  assert.equal(check({ ...ambiguous, back: '124 0 15 4' }).outcome, 'askOrder');
  assert.equal(check({ ...example, order: 'unknown' }).outcome, 'neither');
  assert.equal(check({ ...ambiguous, front: '1 2 1', back: '4 5 4' }).outcome, 'either');
});
test('punch log indexing counts blank steps and reports both coordinate frames', () => {
  const r = describe({ ...example, back: '4 1 0 124', order: 'punch' }).interpretations[0];
  assert.deepEqual(r.differences, [
    { type: 'missing', backCell: 3, backSite: 5, frontCell: 2, frontDot: 2, inputCell: 2 },
  ]);
});
test('two cells, one mark separate all four layout rules', () => {
  const row = parseRow('1 0', 6);
  assert.deepEqual(
    layouts.map((k) => textRow(transform(row, k))),
    ['0 4', '0 1', '4 0', '1 0']
  );
  assert.deepEqual(row, [1, 0]);
  for (const k of layouts) {
    const r = check({ ...example, front: '1 0', back: textRow(transform(row, k)) });
    assert.deepEqual(r.readings[0].fits, [k]);
  }
});
test('a match can be compatible with several rules', () => {
  for (const [front, back, fits] of [
    ['1 4', '1 4', ['turn', 'copy']],
    ['14 25', '25 14', ['turn', 'orderOnly']],
    ['1 1', '4 4', ['turn', 'columnsOnly']],
    ['0 0', '0 0', layouts],
  ]) {
    const r = check({ ...example, front, back });
    assert.equal(r.outcome, 'match');
    assert.deepEqual(r.readings[0].fits, fits);
  }
});
test('Unicode anchors, bottom row, and first and last blank', () => {
  assert.equal(textRow(parseRow('⠀⡋⣿⠀', 8)), '0 1247 12345678 0');
  assert.equal(symbols(parseRow('0 1247 12345678 0', 8)), '⠀⡋⣿⠀');
  assert.equal(textRow(plan('7 8 1247', 8).scan), '1458 7 8');
  assert.equal(textRow(plan('0 1 0 0', 6).scan), '0 0 4 0');
  assert.equal(check({ front: '⠀⠁⠀⠀', back: '0 0 4 0', order: 'scan', dots: 6 }).outcome, 'match');
});
test('strict grammar never erases ambiguity or pads rows', () => {
  const cases = [
    ['', 'empty'],
    [' 1', 'space'],
    ['1  ', 'space'],
    ['1  2', 'space'],
    ['1\n', 'syntax'],
    ['1\t2', 'syntax'],
    ['1 22', 'ascending', 2],
    ['41', 'ascending', 1],
    ['0 03', 'range', 2],
    ['7', 'range', 1],
    ['⡀', 'range', 1],
    ['⠁ ⠃', 'mixed'],
    ['⠁0', 'mixed'],
    ['０', 'syntax'],
    ['1.2', 'syntax'],
    ['9', 'syntax'],
    ['\u2800'.repeat(65), 'long'],
  ];
  for (const [s, c, i] of cases) checkError(() => parseRow(s, 6), c, i);
  checkError(() => check({ ...example, back: '0 0' }), 'width');
  checkError(() => check({ ...example, order: 'left' }), 'order');
  checkError(() => check({ ...example, dots: '6' }), 'size');
  checkError(() => check(null), 'request');
  checkError(() => transform([4], 'rotate'), 'transform');
  for (const invalid of [-1, 256, Infinity, 0.25, NaN]) checkError(() => sites(invalid), 'mask');
  assert.equal(parseRow(Array(64).fill('12345678').join(' '), 8).length, 64);
});
test('all 64 + 256 masks round trip through Unicode, notation and reflection', () => {
  for (const n of [6, 8])
    for (let m = 0; m < 2 ** n; m++) {
      assert.equal(mirror(mirror(m)), m);
      assert.equal(sites(mirror(m)).length, sites(m).length);
      assert.deepEqual(parseRow(textRow([m]), n), [m]);
      assert.deepEqual(parseRow(symbols([m]), n), [m]);
    }
});
test('every two-cell pair agrees with a separate physical grid', () => {
  // A global horizontal flip of the physical pixel columns, no use of the engine mapping.
  const grid = [
    [1, 4],
    [2, 5],
    [3, 6],
    [7, 8],
  ];
  for (const n of [6, 8]) {
    const rows = grid.slice(0, n / 2);
    for (let a = 0; a < 2 ** n; a++)
      for (let b = 0; b < 2 ** n; b++) {
        const expected = [0, 0];
        for (const line of rows) {
          const pins = [a, b].flatMap((m) => line.map((d) => Boolean(m & (2 ** (d - 1)))));
          pins.reverse().forEach((set, k) => {
            if (set) expected[Math.floor(k / 2)] |= 2 ** (line[k % 2] - 1);
          });
        }
        assert.deepEqual(transform([a, b]), expected);
      }
  }
});
test('every single changed site at every position on both sample strips is localized', () => {
  for (const n of [6, 8]) {
    const read = n === 6 ? [1, 3, 0, 37, 63] : [64, 3, 0, 128, 255];
    const wanted = transform(read);
    for (let j = 0; j < read.length; j++)
      for (let bit = 0; bit < n; bit++) {
        const scan = wanted.slice();
        scan[j] ^= 2 ** bit;
        for (const order of ['scan', 'punch']) {
          const r = check({
            front: symbols(read),
            back: symbols(order === 'scan' ? scan : scan.slice().reverse()),
            dots: n,
            order,
          });
          const [x] = r.readings;
          assert.equal(x.changes.length, 1);
          const [z] = x.changes;
          assert.equal(z.inputCell, order === 'scan' ? j + 1 : read.length - j);
          assert.equal(z.frontCell, read.length - j);
          assert.equal(z.backCell, j + 1);
          assert.equal(z.backSite, bit + 1);
          assert.equal(z.type, scan[j] > wanted[j] ? 'extra' : 'missing');
          const updated = x.reconstructed.slice();
          updated[z.frontCell - 1] ^= 2 ** (z.frontDot - 1);
          assert.deepEqual(updated, read);
        }
      }
  }
});

test('a saved comparison keeps both interpretations and can be checked again', () => {
  const initial = readReport(JSON.stringify(ambiguous));
  assert.equal(initial.rechecked, false);
  const saved = saveCheck(ambiguous);
  const fresh = readReport('\ufeff' + JSON.stringify(saved, null, 2));
  assert.equal(fresh.rechecked, true);
  assert.deepEqual(fresh.comparison, initial.comparison);
  assert.deepEqual(
    fresh.comparison.interpretations.map((x) => x.match),
    [false, true]
  );
  assert.deepEqual(cardKeys(fresh), ['order', 'blank', 'offset']);
  const sym = saveCheck({ ...example, front: '1 4', back: '1 4' });
  assert.deepEqual(cardKeys(sym), ['order', 'symmetry', 'test']);
  const one = saveCheck({ ...example, front: '1 0', back: '0 4' });
  assert.deepEqual(cardKeys(one), ['order', 'blank', 'test']);
  const bottom = saveCheck({ ...example, front: '7 8 1247', back: '1458 7 8', dots: 8 });
  assert.deepEqual(cardKeys(bottom), ['order', 'unicode']);
});

test('stale order, changed site, omitted alternatives and invented verdicts fail closed', () => {
  for (const change of [
    (r) => (r.input.order = 'punch'),
    (r) => (r.comparison.outcome = 'match'),
    (r) => r.comparison.interpretations.shift(),
    (r) => (r.comparison.interpretations[0].differences[0].backSite = 6),
    (r) => r.comparison.width++,
    (r) => (r.input.back = '4 15 0 125'),
    (r) => (r.extra = true),
  ]) {
    const value = saveCheck(ambiguous);
    change(value);
    checkError(() => readReport(JSON.stringify(value)), 'inconsistent');
  }
  checkError(() => readReport(JSON.stringify({ ...example, back: '0 0' })), 'width');
  checkError(() => readReport(JSON.stringify({ ...example, note: 1 })), 'request');
  checkError(() => readReport('null'), 'request');
  checkError(() => readReport('{"format":"future"}'), 'version');
  checkError(() => readReport('{'), 'expected JSON');
  checkError(() => readReport(' '.repeat(524289)), 'too large');
});

test('largest two-way report can be rechecked without loss', () => {
  const value = saveCheck({ front: '⣿'.repeat(64), back: '⠀'.repeat(64), dots: 8, order: 'unknown' });
  const report = readReport(JSON.stringify(value, null, 2));
  assert.equal(report.comparison.outcome, 'neither');
  assert.deepEqual(
    report.comparison.interpretations.map((x) => x.missing),
    [512, 512]
  );
  assert.deepEqual(cardKeys(report), ['order', 'unicode', 'blank', 'offset']);
});

test('standalone HTML uses the shipped kernel, guide, pin and evidence', () => {
  const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const page = read('Turn-the-Sheet.html');
  const core = page.match(/<script id="kernel">([\s\S]*?)<\/script>/u)[1];
  const reader = page.match(/<script id="report">([\s\S]*?)<\/script>/u)[1];
  const records = JSON.parse(
    page.match(/<script type="application\/json" id="notes">([\s\S]*?)<\/script>/u)[1]
  );
  assert.equal(
    core.trim(),
    read('slate.mjs')
      .replace(/^export /gm, '')
      .trim()
  );
  assert.equal(
    reader.trim(),
    read('report.mjs')
      .replace(/^import .+;\n/gm, '')
      .replace(/^export \{ sameResult \};\n/gm, '')
      .replace(/^export /gm, '')
      .trim()
  );
  assert.deepEqual(records.pin, JSON.parse(read('pin.json')));
  assert.deepEqual(
    records.guide,
    read('field-guide.md')
      .trim()
      .split(/\n+(?=# )/u)
  );
  assert.deepEqual(records.evidence, JSON.parse(read('evidence.json')));
  assert.doesNotMatch(page, /<(?:script|link|img|iframe)[^>]*\s(?:src|href)=/i);
});
