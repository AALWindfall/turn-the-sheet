// SPDX-License-Identifier: Apache-2.0
// This module runs identically in the local browser and the Knolo consumer.
import { parseRow, RowError, describe } from './slate.mjs';
import { sameResult } from './report.mjs';

const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const exactFields = (x, fields) =>
  plain(x) && Object.keys(x).length === fields.length && fields.every((k) => Object.hasOwn(x, k));
const reject = (code) => {
  throw new RowError(code, 'spots');
};
export const spotFormat = 'turn-the-sheet/observations/1';

// Only allow the small data vocabulary. Never run retrieved text as code.
export function readRule(card) {
  const fence = String.fromCharCode(96).repeat(3);
  const marker = '\nRule\n' + fence + 'json\n';
  if (typeof card !== 'string' || card.split(marker).length !== 2) reject('rule');
  let rule;
  try {
    rule = JSON.parse(card.split(marker)[1].split('\n' + fence)[0]);
  } catch {
    reject('rule');
  }
  if (
    !exactFields(rule, ['id', 'priority', 'table']) ||
    rule.id !== 'paired-sites/1' ||
    !Array.isArray(rule.priority) ||
    rule.priority.length !== 8 ||
    new Set(rule.priority).size !== 8 ||
    rule.priority.some((n) => !Number.isInteger(n) || n < 1 || n > 8) ||
    !exactFields(rule.table, ['11', '00', '10', '01', 'partial', 'flat'])
  )
    reject('rule');
  const actions = Object.values(rule.table);
  if (actions.some((a) => !['scan', 'punch', 'wait', 'conflict', 'indistinguishable'].includes(a)))
    reject('rule');
  // The table drives interpretation. Refuse a table that points to the wrong
  // direction even when it uses entirely valid field names.
  for (const [a, b] of [
    [0, 1],
    [1, 0],
  ]) {
    const row = [a, b];
    const policy = compilePair(row, 6, rule);
    if (
      policy.resolve('' + a + b) !== 'scan' ||
      policy.resolve('' + b + a) !== 'punch' ||
      policy.resolve('00') !== 'conflict' ||
      policy.resolve('11') !== 'conflict' ||
      policy.resolve('?0') !== 'wait' ||
      compilePair([a, a], 6, rule).resolve() !== 'indistinguishable'
    )
      reject('rule');
  }
  Object.freeze(rule.table);
  Object.freeze(rule.priority);
  return Object.freeze(rule);
}

// The target never enters the selection or interpretation of observations.
// Counts are measured left to right on the physical back, both at the SAME site.
export function compilePair(row, dots, rule, start = 0, avoid = 0) {
  for (let i = start, j = row.length - 1 - start; i < j; i++, j--) {
    if (row[i] === row[j]) continue;
    const site = rule.priority.find((k) => k !== avoid && k <= dots && ((row[i] ^ row[j]) & (1 << (k - 1))) !== 0);
    if (!site && avoid) continue;
    if (!site) reject('missing site');
    const flag = 1 << (site - 1);
    const first = row[i] & flag ? '1' : '0',
      last = row[j] & flag ? '1' : '0';
    const pair = Object.freeze({ left: i + 1, right: j + 1, site });
    return fixedPair(pair,first,last,rule);
  }
  return {
    pair: null,
    resolve(marks) {
      if (marks !== undefined) reject('no pair');
      return rule.table.flat;
    },
  };
}

// Also used for a reserve site fixed by the drift planner.
export function fixedPair(pair,first,last,rule) {
  if (!['01','10'].includes(first+last)) reject('missing site');
  return {
    pair,
    resolve(marks) {
      if (typeof marks !== 'string' || !/^[01?]{2}$/u.test(marks)) reject('marks');
      const key = marks.includes('?')
        ? 'partial'
        : Number(marks[0] === first).toString() + Number(marks[1] === last);
      return rule.table[key];
    },
  };
}

export function askSites({ back, dots }, rule) {
  const entry = parseRow(back, dots, 'back');
  const { pair } = compilePair(entry, dots, rule);
  return { width: entry.length, dots, pair };
}

// Input may omit the target. A physical observation can support one
// orientation even when that orientation reveals a genuine mismatch.
export function inspectSites(input, rule) {
  if (!plain(input) || Object.keys(input).some((k) => !['back', 'dots', 'front', 'observation'].includes(k)))
    reject('request');
  const { back, dots, observation: o } = input;
  const entry = parseRow(back, dots, 'back');
  const policy = compilePair(entry, dots, rule);
  const q = { width: entry.length, dots, pair: policy.pair };
  const hasFront = Object.hasOwn(input, 'front');
  if (hasFront && parseRow(input.front, dots, 'front').length !== entry.length)
    throw new RowError('width', 'back');
  if (!Object.hasOwn(input, 'observation'))
    return { question: q, decision: q.pair ? 'ask' : policy.resolve(), comparison: null };
  if (
    !q.pair ||
    !exactFields(o, ['left', 'right', 'site', 'marks']) ||
    !sameResult({ left: o.left, right: o.right, site: o.site }, q.pair)
  )
    reject('wrong pair');
  const decision = policy.resolve(o.marks);
  const order = ['scan', 'punch'].includes(decision) ? decision : null;
  const comparison = hasFront && order ? describe({ back, front: input.front, dots, order }) : null;
  return { question: q, decision, comparison };
}

// A citation binds the shipped guide and exact saved query bundle. Fresh
// retrievals have different receipt IDs, while the object ID is reproducible.
export function spotReference(note) {
  if (
    !note?.verify?.ok ||
    note.verify.decision !== 'allow' ||
    note.verify.integrity !== 'record-and-replay' ||
    !note.objectId ||
    !note.cite?.bundleSha256 ||
    note.cite.pack?.byteSha256 !== note.verify.byteSha256 ||
    note.cite.pack?.stateRoot !== note.verify.stateRoot
  )
    reject('reference');
  return { objectId: note.objectId, pack: note.cite.pack, bundleSha256: note.cite.bundleSha256 };
}

export function spotReport(input, rule, reference) {
  const evaluation = inspectSites(input, rule);
  return { format: spotFormat, rule: rule.id, reference, input, evaluation };
}
export function replaySpots(file, rule, reference) {
  if (!plain(file) || file.format !== spotFormat) reject('version');
  if (!sameResult(file.reference, reference)) reject('different evidence');
  const fresh = spotReport(file.input, rule, reference);
  if (!sameResult(file, fresh)) reject('inconsistent');
  return fresh;
}
