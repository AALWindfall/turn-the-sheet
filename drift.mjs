// SPDX-License-Identifier: Apache-2.0
// Preflight four whole-row miscounts before releasing a question.
import { RowError } from './slate.mjs';
import { sameResult } from './report.mjs';

export function readDriftRule(card) {
  const fence = String.fromCharCode(96).repeat(3);
  const parts = typeof card === 'string' ? card.split('\nRule\n' + fence + 'json\n') : [];
  let rule;
  try {
    if (parts.length !== 2 || !parts[1].includes('\n' + fence)) throw Error();
    rule = JSON.parse(parts[1].split('\n' + fence)[0]);
    if (
      ![0, 1, 2].includes(rule.budget) ||
      !sameResult(rule, {
        id: 'counting-drift/2',
        offsets: [-1, 1],
        edge: 'unknown',
        budget: rule.budget,
        onAlias: 'realign',
        strict: { differentSite: true, control: true, minimum: 2 },
      })
    )
      throw Error();
  } catch {
    throw new RowError('rule', 'drift');
  }
  Object.freeze(rule.offsets);
  Object.freeze(rule.strict);
  return Object.freeze(rule);
}
export function atSite(row, cell, site) {
  return String((row[cell - 1] >> (site - 1)) & 1);
}

// A bit means this physical position excludes one error as an explanation
// for an opposite-order answer. A position outside the strip excludes nothing.
function distinctions(row, cell, site, rule) {
  const last = row.length + 1;
  let mask = 0,
    bit = 1;
  for (const reversed of [false, true]) {
    const opposite = atSite(row, reversed ? cell : last - cell, site);
    for (const step of rule.offsets) {
      const shifted = cell + step;
      if (
        shifted >= 1 &&
        shifted <= row.length &&
        atSite(row, reversed ? last - shifted : shifted, site) !== opposite
      )
        mask |= bit;
      bit *= 2;
    }
  }
  return mask;
}
const ALL_ERRORS = 15;
// Only 16 possible exclusion sets. For each set keep a shortest list of
// additional sites that attains it. A duplicate site never adds coverage.
function shortestExtras(list, budget) {
  let plans = new Map([[0, []]]);
  for (let step = 0; step < budget; step++) {
    const next = new Map(plans);
    for (const [mask, used] of plans) {
      for (const [bits, coordinate] of list) {
        const covered = mask | bits;
        if (!next.has(covered)) next.set(covered, [...used, coordinate]);
      }
    }
    plans = next;
  }
  return [...plans].sort((a, b) => a[1].length - b[1].length);
}
// For a stronger check, demand a direction-independent control and enough
// evidence that one further error cannot repair the opposite prediction.
function strongerPlanner(row, sites, masks, first, rule) {
  const controls = new Map();
  const available = [];
  const used = (p, c, s) => p.site === s && (p.left === c || p.right === c);
  for (let cell = 1; cell <= row.length; cell++)
    for (const site of sites) {
      if (used(first, cell, site)) continue;
      const mask = masks[cell][site];
      const point = Object.freeze({ cell, site });
      if (mask) available.push({ mask, point });
      // A control is never part of either directional pair. Two controls
      // with the same mask are interchangeable as the mandatory first guard.
      if (atSite(row, cell, site) === atSite(row, row.length + 1 - cell, site) && !controls.has(mask))
        controls.set(mask, point);
    }
  return (second) => {
    if (rule.budget === 0 || (rule.strict.differentSite && second.site === first.site)) return null;
    let once = 0,
      twice = 0;
    for (const { left, right, site } of [first, second])
      for (const cell of [left, right]) {
        const mask = masks[cell][site];
        twice |= once & mask;
        once |= mask;
      }
    let fallback = null;
    for (const [mask, control] of controls) {
      const protectedBits = twice | (once & mask);
      if (protectedBits === ALL_ERRORS) return [control];
      // At most one extra remains. It cannot cover an error twice.
      if (fallback || rule.budget < 2 || (once | mask) !== ALL_ERRORS) continue;
      const extra = available.find(
        ({ mask: bits, point: p }) =>
          (protectedBits | bits) === ALL_ERRORS && p !== control && !used(second, p.cell, p.site)
      );
      if (extra) fallback = [control, extra.point];
    }
    return fallback;
  };
}
export function planDrift(row, dots, rules, first, strict = false) {
  const { primary, cross, drift } = rules;
  const last = row.length + 1;
  const sites = primary.priority.filter((d) => d <= dots);
  const masks = [null];
  const extras = new Map();
  for (let cell = 1; cell <= row.length; cell++) {
    const table = [];
    for (const site of sites) {
      const mask = distinctions(row, cell, site, drift);
      table[site] = mask;
      if (mask && !extras.has(mask)) extras.set(mask, Object.freeze({ cell, site }));
    }
    masks.push(table);
  }
  const choices = strict ? null : shortestExtras(extras, drift.budget);
  const stronger = strict ? strongerPlanner(row, sites, masks, first, drift) : null;
  const bits = (p) => masks[p.left][p.site] | masks[p.right][p.site];
  const base = bits(first);
  let best = null,
    hasSecond = false;
  const priorities = cross.reserve === 'different-site-first' ? [false, true] : [null];
  for (const repeat of priorities) {
    for (let left = first.left + 1; left < last - left; left++) {
      const right = last - left;
      for (const site of sites) {
        if (repeat !== null && (site === first.site) !== repeat) continue;
        if (atSite(row, left, site) === atSite(row, right, site)) continue;
        hasSecond = true;
        const pair = { left, right, site };
        const covered = base | bits(pair);
        const guards = strict
          ? stronger(pair)
          : choices.find(([extra]) => (covered | extra) === ALL_ERRORS)?.[1];
        if (!guards || (best && best.guards.length <= guards.length)) continue;
        best = { pair: Object.freeze(pair), guards: Object.freeze(guards), blocked: false };
        if (best.guards.length === (strict ? 1 : 0)) return best;
      }
    }
  }
  return best ?? { pair: null, guards: Object.freeze([]), blocked: hasSecond };
}
