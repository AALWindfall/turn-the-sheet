// SPDX-License-Identifier: Apache-2.0
import { parseRow } from './slate.mjs';
import { atSite } from './drift.mjs';
import { readerPositions } from './reader.mjs';

// Private display only, after acceptance or replay. Never alter a saved decision.
export function explainPartial(report) {
  if (report.evaluation.decision !== 'wait') return null;
  const row = parseRow(report.input.back, report.input.dots);
  const certain = [],
    directional = [],
    votes = new Set();
  for (const { cell, site, index } of readerPositions(report.question)) {
    const answer = report.reply.marks[index];
    if (answer === '?') continue;
    const left = atSite(row, cell, site);
    const right = atSite(row, row.length + 1 - cell, site);
    if (left === right) {
      if (answer !== left) certain.push({ cell, site });
    } else {
      votes.add(answer === left);
      directional.push({ cell, site });
    }
  }
  // Conflicting votes implicate a group. They cannot identify who was wrong.
  const opposed = votes.size === 2 ? directional : [];
  if (!certain.length && !opposed.length) return null;
  const reason = !certain.length ? 'split' : opposed.length ? 'both' : 'fixed';
  return { reason, certain, opposed };
}
