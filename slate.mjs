// SPDX-License-Identifier: Apache-2.0
// Dot numbers on the front, geometric positions on the back, always viewer-relative.
export const MAX_CELLS = 64;
export const orders = ['scan', 'punch', 'unknown'];
export const layouts = ['turn', 'orderOnly', 'columnsOnly', 'copy'];
const right = [4, 5, 6, 1, 2, 3, 8, 7];
export class RowError extends Error {
  constructor(code, field, at = 0) {
    super([field, code, at ? 'cell ' + at : ''].filter(Boolean).join(' / '));
    this.code = code;
    this.field = field;
    this.at = at;
  }
}
function sizeOK(n) {
  if (n !== 6 && n !== 8) throw new RowError('size', 'dots');
}
export function parseRow(value, n, field = 'row') {
  sizeOK(n);
  const fail = (code, at) => {
    throw new RowError(code, field, at);
  };
  if (typeof value !== 'string' || !value.length) fail('empty');
  if (value.length > MAX_CELLS * 9 - 1) fail('long');
  if (/[\u2800-\u28ff]/u.test(value)) {
    if (/[^\u2800-\u28ff]/u.test(value)) fail('mixed');
    if (value.length > MAX_CELLS) fail('long');
    return Array.from(value, (symbol, i) => {
      const mask = symbol.charCodeAt(0) - 0x2800;
      if (mask >= 2 ** n) fail('range', i + 1);
      return mask;
    });
  }
  if (/[^0-8 ]/u.test(value)) fail('syntax');
  const tokens = value.split(' ');
  if (tokens.length > MAX_CELLS) fail('long');
  return tokens.map((t, i) => {
    if (!t) fail('space', i + 1);
    if (t === '0') return 0;
    let mask = 0,
      last = 0;
    for (const c of t) {
      const d = Number(c);
      if (!d || d > n) fail('range', i + 1);
      if (d <= last) fail('ascending', i + 1);
      last = d;
      mask += 2 ** (d - 1);
    }
    return mask;
  });
}
export function sites(mask) {
  if (!Number.isInteger(mask) || mask < 0 || mask > 255) throw new RowError('mask', 'cell');
  return right.map((_, i) => i + 1).filter((d) => (mask & (2 ** (d - 1))) !== 0);
}
export function textRow(row) {
  return row.map((m) => sites(m).join('') || '0').join(' ');
}
export function symbols(row) {
  return row
    .map((m) => {
      sites(m);
      return String.fromCharCode(0x2800 + m);
    })
    .join('');
}
export function mirror(mask) {
  return sites(mask).reduce((v, d) => v + 2 ** (right[d - 1] - 1), 0);
}
export function transform(row, name = 'turn') {
  if (!layouts.includes(name)) throw new RowError('transform', 'layout');
  const out = name === 'turn' || name === 'columnsOnly' ? row.map(mirror) : row.slice();
  return name === 'turn' || name === 'orderOnly' ? out.reverse() : out;
}
function tally(row) {
  return row.reduce((sum, m) => sum + sites(m).length, 0);
}
const same = (a, b) => a.length === b.length && a.every((m, i) => m === b[i]);
export function plan(front, dots = 6) {
  const read = parseRow(front, dots, 'front');
  const scan = transform(read);
  return { dots, width: read.length, read, scan, punch: scan.slice().reverse() };
}
function hypothesis(job, entry, order) {
  const { read, scan, width } = job;
  const seen = order === 'scan' ? entry.slice() : entry.slice().reverse();
  const changes = [];
  // The input is a whole observed row. Never slide, crop or fill it to obtain a match.
  for (let i = 0; i < width; i++) {
    const delta = seen[i] ^ scan[i];
    for (const site of sites(delta)) {
      changes.push({
        type: seen[i] & (2 ** (site - 1)) ? 'extra' : 'missing',
        backCell: i + 1,
        backSite: site,
        frontCell: width - i,
        frontDot: right[site - 1],
        inputCell: order === 'scan' ? i + 1 : width - i,
      });
    }
  }
  const fits = layouts.filter((label) => same(transform(read, label), seen));
  const missing = changes.filter((item) => item.type === 'missing').length;
  return {
    order,
    seen,
    reconstructed: transform(seen),
    fits,
    changes,
    missing,
    extra: changes.length - missing,
    match: changes.length === 0,
    targetCount: tally(scan),
    actualCount: tally(seen),
  };
}
export function check(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) throw new RowError('request', 'input');
  const { front, back, dots, order } = request;
  sizeOK(dots);
  if (!orders.includes(order)) throw new RowError('order', 'order');
  const job = plan(front, dots);
  const entry = parseRow(back, dots, 'back');
  if (entry.length !== job.width) throw new RowError('width', 'back');
  const readings = (order === 'unknown' ? ['scan', 'punch'] : [order]).map((mode) =>
    hypothesis(job, entry, mode)
  );
  let outcome;
  if (order === 'unknown') {
    const hits = readings.filter((r) => r.match).length;
    outcome = ['neither', 'askOrder', 'either'][hits];
  } else outcome = readings[0].match ? 'match' : 'different';
  return { ...job, order, entry, outcome, readings };
}
// Plain values for local scripts and screen-reader friendly reports.
export function describe(request) {
  const r = check(request);
  return {
    outcome: r.outcome,
    width: r.width,
    dots: r.dots,
    targetFront: textRow(r.read),
    targetBackLeftToRight: textRow(r.scan),
    targetBackRightToLeft: textRow(r.punch),
    interpretations: r.readings.map((t) => ({
      order: t.order,
      match: t.match,
      reconstructedFront: textRow(t.reconstructed),
      compatibleLayouts: t.fits,
      targetCount: t.targetCount,
      actualCount: t.actualCount,
      missing: t.missing,
      extra: t.extra,
      differences: t.changes,
    })),
  };
}

// The portable report contains the input, including any unresolved order.
// Never promote one of two readings just because that reading matches.
export function saveCheck(input) {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).sort().join('|') !== 'back|dots|front|order'
  ) {
    throw new RowError('request', 'input');
  }
  const { front, back, dots, order } = input;
  return { format: 'turn-the-sheet/1', input: { front, back, dots, order }, comparison: describe(input) };
}
