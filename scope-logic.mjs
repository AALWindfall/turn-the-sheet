// SPDX-License-Identifier: Apache-2.0
// Two public exercises with exactly two pinned sources. Both stay mounted
// on every call. Only the requested imageIds change.
import * as core from '@knolo/core';
import { eligible } from './passage-plan.mjs';
import { assess, check, record } from './window-logic.mjs';

const windows = '1be1d3583d0fc9fbb7d34923d611a2a752edf2600672b55b3746b991a5edf501';
const worksheet = '9bd0f6c0649229f1d5f5b2b4e94ab12b4403ac86dfca3c0ae084fafc3a9e80c8';
const shared = '5193117425ca38a311831e83f98671c260bea6b1746d52b5fc6aa2d8b658ffd9';

export function examples({ plan, image, policy, other }, sha) {
  check(other instanceof Uint8Array && ['skills', 'slate'].includes(plan.imageId));
  check(plan.sha256 === sha(image) && sha(policy) === shared);
  check(plan.policySha256 === shared && plan.principal === 'box:reader');
  const ordered = plan.imageId === 'skills' ? [image, other] : [other, image];
  check(sha(ordered[0]) === windows && sha(ordered[1]) === worksheet);
  return ordered.map((bytes, i) => {
    const source = core.mountKnowledgeImageV5(bytes);
    const objects = eligible(core, source, policy, plan.principal);
    const spec = { imageId: i ? 'slate' : 'skills', stateRoot: source.stateRoot,
      sha256: sha(bytes), principal: plan.principal, maxExcerptBytes: plan.maxExcerptBytes };
    return { plan: spec, policy, image: bytes, objects };
  });
}

export async function compareScopes(plan, approvedSha256, sha, run, keep, reader = '0.2.5') {
  const limit = plan.after;
  const checks = [];
  for (const mode of ['visible', 'only']) {
    const imageIds = mode === 'only' ? [plan.imageId] : undefined;
    const order = imageIds ?? ['skills', 'slate'];
    const rows = [];
    for (const [i, task] of plan.cases.entries()) {
      const call = await run(limit, task.query, imageIds, i + 1);
      if (!call) return null;
      const { verified, hits } = call;
      check(verified.length === order.length);
      const sources = [];
      for (const [j, item] of verified.entries()) {
        const imageId = order[j];
        const summary = record(task, item, imageId, sha);
        const file = 'scope/' + mode + '-' + (i + 1) + '-' + (j + 1) + '.json';
        const digest = await keep(file, item, imageId);
        sources.push({ imageId, hits: summary.hits, bytes: summary.bytes, file,
          planRoot: summary.planRoot, resultRoot: summary.resultRoot, bundleSha256: digest });
      }
      // Another mount occupies a position but cannot supply approved text.
      // For a no-hit control, even a single result from either mount matters.
      const own = h => h.imageId === plan.imageId;
      const spans = hits.map(h => own(h) ? h : { objectId: null });
      rows.push({
        number: i + 1, control: task.need === 'empty', ...assess(task.need, spans),
        sourceRanks: assess(task.need, hits.filter(own)).ranks,
        positions: hits.map(h => h.imageId), sources,
      });
    }
    checks.push({ mode, order, passed: rows.filter(r => r.ok).length, rows });
  }
  return { version: 1, approvedSha256, reader, limit, maxExcerptBytes: plan.maxExcerptBytes,
    windows, worksheet, target: plan.imageId, policy: shared, checks };
}
