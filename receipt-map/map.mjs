// SPDX-License-Identifier: Apache-2.0
// Compare the host's last JSON handoff with an independently retained search.
// Verify the reference first. No receipt authenticates a host's global ranking.
const own = (x, key) => Object.hasOwn(x, key);
const fields = (x, keys) => !!x && typeof x === 'object' && !Array.isArray(x) &&
  Object.keys(x).length === keys.length && keys.every(k => own(x, k));
const rowKeys = ['imageId', 'receiptId', 'objectId', 'start', 'end', 'excerpt'];
const sourceKeys = ['imageId', 'receiptId'];
const pair = ({ imageId, receiptId }) => ({ imageId, receiptId });
const copy = (row, keys) => Object.fromEntries(keys.map(k => [k, row[k]]));

export function question(input) {
  if (typeof input !== 'string' || input.length > 4096 || !input.isWellFormed()) return null;
  const q = input.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  return q && !/\p{Cc}/u.test(q) && new TextEncoder().encode(q).length <= 4096 ? q : null;
}

// Keep the bound outside the display. A truncated list cannot select its own limit.
function visible(response, top) {
  if (top === undefined) return response.hits;
  if (!Number.isSafeInteger(top) || top < 1 || top > 1000) throw new Error('Invalid display limit.');
  return response.hits.slice(0, top);
}

export function present({ query, response }, top) {
  return {
    query, sources: response.receipts.map(pair),
    rows: visible(response, top).map(h => copy(h, rowKeys)),
  };
}

// Model only the three fields actually printed in the recorded Windows example.
export function firstOnly({ query, response }, top) {
  return {
    query, paths: visible(response, top).map(h => h.objectId),
    receiptId: response.receipts[0].receiptId,
  };
}

function mismatch(row, hit) {
  if (!fields(row, rowKeys)) return 'row-format';
  if (row.imageId !== hit.imageId) return 'source';
  if (row.receiptId !== hit.receiptId) return 'receipt';
  if (row.objectId !== hit.objectId) return 'object';
  if (row.start !== hit.start || row.end !== hit.end) return 'range';
  if (row.excerpt !== hit.excerpt) return 'text';
  return null;
}

export function compare({ query, response }, display, top) {
  const expected = visible(response, top);
  const paths = fields(display, ['query', 'paths', 'receiptId']) &&
    Array.isArray(display.paths) && typeof display.receiptId === 'string';
  const full = fields(display, ['query', 'sources', 'rows']) &&
    Array.isArray(display.rows) && Array.isArray(display.sources);
  const mode = paths ? 'paths' : full ? 'rows' : 'unknown';
  const printed = paths ? display.paths : full ? display.rows : [];
  const issues = [];
  const sameQuery = mode !== 'unknown' && question(display.query) === query;
  if (mode === 'unknown') issues.push('format');
  else if (!sameQuery) issues.push('query');
  if (printed.length !== expected.length) issues.push('length');
  if (paths) issues.push('paths-only');

  // The source ledger is mandatory even for a zero-hit source or a short prefix.
  const sources = response.receipts.map((r, i) => {
    const s = full ? display.sources[i] : null;
    const attached = paths ? display.receiptId === r.receiptId :
      fields(s, sourceKeys) && s.imageId === r.imageId && s.receiptId === r.receiptId;
    return { index: i + 1, attached, hits: 0, expected: 0, matched: 0 };
  });
  const index = new Map(response.receipts.map((s, i) => [s.receiptId, i]));
  if (sources.some(s => !s.attached) || (full && display.sources.length !== sources.length)) {
    issues.push('ledger');
  }
  // A path-only observation cannot distinguish a second mount of the same object.
  const counts = new Map();
  for (const h of response.hits) {
    counts.set(h.objectId, 1 + (counts.get(h.objectId) ?? 0));
    sources[index.get(h.receiptId)].hits++;
  }
  const rows = expected.map((hit, i) => {
    const source = sources[index.get(hit.receiptId)];
    source.expected++;
    let issue;
    if (!sameQuery) issue = mode === 'unknown' ? 'format' : 'query';
    else if (i >= printed.length) issue = 'missing';
    else if (paths) {
      if (printed[i] !== hit.objectId) issue = 'object';
      else if (counts.get(hit.objectId) !== 1) issue = 'ambiguous';
      else issue = source.attached ? null : 'unattached';
    } else {
      issue = mismatch(printed[i], hit);
      if (!issue && !source.attached) issue = 'unattached';
    }
    if (!issue) source.matched++;
    return { rank: i + 1, source: source.index, within: source.expected, issue };
  });
  const matched = rows.filter(r => !r.issue).length;
  if (matched !== rows.length) issues.push('rows');
  return {
    ok: !issues.length, mode, issues, matched, expected: expected.length, printed: printed.length,
    hidden: response.hits.length - expected.length, sources, rows,
  };
}
