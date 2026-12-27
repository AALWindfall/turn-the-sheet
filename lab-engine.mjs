// SPDX-License-Identifier: Apache-2.0
// No DOM or network. The worker receives a frozen choice of files and
// questions. Re-running a different limit creates a different plan.
import * as core from '@knolo/core';
import { draftPlan, DraftError } from './passage-plan.mjs';
import { bounded, prepare, record, finish } from './window-logic.mjs';
import { searchOnce } from './local-search.mjs';
import { hash } from './memory-io.mjs';

const MiB = 1024 * 1024;
const utf8 = new TextEncoder();
const text = (obj) => utf8.encode(JSON.stringify(obj, null, 2) + '\n');

export function validateLoad(image, policy, questions) {
  if (!(image instanceof Uint8Array && bounded(image.length, 2 * MiB) &&
      policy instanceof Uint8Array && bounded(policy.length, 64 * 1024))) return 'FILES';
  const { cases, limits, maxExcerptBytes, principal, imageId } = questions;
  if (text(questions).length > 64 * 1024) return 'TEXT';
  if (!Array.isArray(cases) || !bounded(cases.length, 6) || !Array.isArray(limits) ||
      !bounded(limits.length, 3) || !limits.every((n) => bounded(n, 8)) ||
      !bounded(maxExcerptBytes, 8192) || !bounded(principal?.length, 160) ||
      !bounded(imageId?.length, 80) ||
      cases.some((c) => c.need !== 'empty' && (!Array.isArray(c.need) || !bounded(c.need.length, 4)))) {
    return 'FORMAT';
  }
  if ((image.length + policy.length) * 2 * cases.length * limits.length > 16 * MiB) return 'BUDGET';
  return null;
}

export async function experiment(input, progress = () => {}) {
  const { image, policy, questions, strict, inspect, showText } = input;
  const problem = validateLoad(image, policy, questions);
  if (problem) return { error: problem };
  let stage = 'IMAGE', caseNumber, version, limit;
  try {
    if (typeof strict !== 'boolean' || typeof inspect !== 'boolean') return { error: 'FORMAT' };
    if (!inspect && typeof globalThis.crypto?.randomUUID !== 'function') return { error: 'CONTEXT' };
    const { plan: pins, objects } = draftPlan(core, hash, image, policy, questions);
    stage = 'FORMAT';
    const raw = text(pins);
    const publicText = showText === true && [
      '1be1d3583d0fc9fbb7d34923d611a2a752edf2600672b55b3746b991a5edf501',
      '9bd0f6c0649229f1d5f5b2b4e94ab12b4403ac86dfca3c0ae084fafc3a9e80c8',
    ].includes(pins.sha256);
    const plan = structuredClone(pins);
    prepare(plan, objects);
    const author = { raw, plan, planHash: hash(raw) };
    if (inspect) return { author };
    if (input.expectedPlan !== undefined && input.expectedPlan !== author.planHash) {
      return { error: 'REVISED' };
    }
    const context = { image, policy, plan, objects };
    const runs = [], exports = [], views = [];
    let size = 0;
    const total = 2 * plan.cases.length * plan.limits.length;
    for (const [side, v] of [['before', '0.2.2'], ['after', '0.2.5']]) {
      version = v;
      for (const count of plan.limits) {
        limit = count;
        const rows = [];
        for (const [i, task] of plan.cases.entries()) {
          caseNumber = i + 1;
          const proceed = await progress({ done: exports.length, total, version, limit, caseNumber });
          if (proceed === false) return { cancelled: true };
          stage = 'SEARCH';
          const live = await searchOnce(context, version, limit, task.query);
          const terms = live.now.queryResult.plan.textQuery?.terms?.length ?? 0;
          if (task.need === 'empty' && !live.result.hits.length && !terms) {
            return { error: 'TERMS', caseNumber, version, limit };
          }
          stage = 'RECEIPT';
          const row = record(task, live, plan.imageId, hash);
          row.file = side + '-' + limit + '-' + caseNumber + '.json';
          rows.push(row);
          size += live.current.length;
          if (size > 12 * MiB) return { error: 'IO_LIMIT' };
          exports.push({ name: 'run/' + row.file, data: live.current });
          if (limit === plan[side]) {
            const hits = live.result.hits.map(({ objectId, start, end, excerpt }) => ({
              objectId, start, end,
              // Never display or save the text of a private search result.
              ...(publicText && { excerpt }),
            }));
            views.push({ file: row.file, terms, hits });
          }
        }
        runs.push({ side, version, limit, rows });
      }
    }
    const report = finish(plan, author.planHash, strict, runs);
    const saved = text(report);
    return { author, report, saved, digest: hash(saved), views, exports };
  } catch (e) {
    // Neither CLI messages nor parsing exceptions may go back to the page.
    const fixed = ['EXCERPT_BOM', 'IMAGE_INVALID', 'IO_LIMIT'];
    if (e instanceof DraftError) {
      const m = /^Case (\d+)(?:, passage (\d+))?\./.exec(e.message);
      return { error: e.code, caseNumber: m && Number(m[1]), passage: m && Number(m[2]) };
    }
    return { error: fixed.includes(e?.code) ? e.code : stage, caseNumber, version, limit };
  }
}
