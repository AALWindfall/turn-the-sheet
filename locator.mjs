// SPDX-License-Identifier: Apache-2.0
// Supply every literal row on one page. Never supply a target row or a back record.
// Only positions, width and dot count belong on the question. Cell and site are one-based as viewed from the back.
export function planPageSites(pageRows, width, { budget = 6, distance = 1 } = {}) {
  const valid = (x, max) => Number.isInteger(x) && x > 0 && x <= max;
  if (
    !Array.isArray(pageRows) ||
    pageRows.length > 10000 ||
    !valid(width, 64) ||
    !Number.isInteger(budget) ||
    budget < 0 ||
    budget > 8 ||
    ![1, 2].includes(distance)
  )
    throw Error('Invalid page or limits');
  const ids = new Set();
  const rows = [];
  for (const { page, row, value } of pageRows) {
    if (
      !valid(page, 10000) ||
      page !== pageRows[0].page ||
      !valid(row, 10000) ||
      ids.has(row) ||
      typeof value !== 'string' ||
      !/^[\u2800-\u28ff]{1,64}$/u.test(value)
    )
      throw Error('Invalid page row');
    ids.add(row);
    if (value.length === width) rows.push({ row, value });
  }
  rows.sort((a, b) => a.row - b.row);
  const dots = rows.some(({ value }) => /[\u2840-\u28ff]/u.test(value)) ? 8 : 6;
  const positions = [];
  const codes = new Uint8Array(rows.length);
  const distinct = new Set(rows.map((x) => x.value)).size;
  const totals = new Uint16Array(1 << budget);
  const ones = new Uint16Array(1 << budget);
  totals[0] = rows.length;
  const front = [0, 4, 5, 6, 1, 2, 3, 8, 7];
  const priority = [1, 4, 2, 5, 3, 6, 7, 8].slice(0, dots);
  const bit = (i, cell, site) => ((rows[i].value.charCodeAt(width - cell) - 0x2800) >> (front[site] - 1)) & 1;
  // Each zero/one split separates pairs with equal codes. At distance two,
  // also count pairs whose prior codes differ in exactly one place.
  for (let k = 0; k < budget && distinct > 1; k++) {
    let best = 0,
      pick;
    const bins = 1 << k;
    for (let cell = 1; cell <= width; cell++)
      for (const site of priority) {
        if (positions.some((p) => p.cell === cell && p.site === site)) continue;
        ones.fill(0, 0, bins);
        for (let i = 0; i < rows.length; i++) ones[codes[i]] += bit(i, cell, site);
        let gain = 0;
        for (let b = 0; b < bins; b++) {
          const zeros = totals[b] - ones[b];
          gain += zeros * ones[b];
          if (distance === 2 && zeros) for (let f = 1; f < bins; f <<= 1) gain += zeros * ones[b ^ f];
        }
        if (gain > best) {
          best = gain;
          pick = { cell, site };
        }
      }
    if (!pick) break;
    positions.push(Object.freeze(pick));
    totals.fill(0);
    for (let i = 0; i < rows.length; i++) {
      codes[i] |= bit(i, pick.cell, pick.site) << k;
      totals[codes[i]]++;
    }
    if (distance === 1 && new Set(codes).size === distinct) break;
  }
  const bins = new Set(codes);
  const short = distance === 2 && [...bins].some((b) => positions.some((_, i) => bins.has(b ^ (1 << i))));
  const state = !rows.length
    ? 'none'
    : rows.length === 1
      ? 'single'
      : bins.size < distinct
        ? 'budget'
        : short
          ? 'distance'
          : distinct < rows.length
            ? 'duplicate'
            : 'ready';
  const question = Object.freeze({ width, dots, positions: Object.freeze(positions) });
  function match(marks) {
    if (typeof marks !== 'string' || marks.length !== positions.length || /[^01?]/u.test(marks))
      throw Error('Expected one answer per position');
    let mask = 0,
      bits = 0;
    for (let i = 0; i < marks.length; i++) {
      if (marks[i] !== '?') mask |= 1 << i;
      if (marks[i] === '1') bits |= 1 << i;
    }
    const possible = rows.filter((_, i) => (codes[i] & mask) === bits);
    const status = !possible.length
      ? 'none'
      : marks.includes('?')
        ? 'unknown'
        : possible.length > 1 && possible.every((x) => x.value === possible[0].value)
          ? 'duplicate'
          : state === 'ready' || state === 'duplicate'
            ? 'candidate'
            : state;
    return { status, rows: possible.map((x) => x.row) };
  }
  return { question, state, count: rows.length, distinct, match };
}
