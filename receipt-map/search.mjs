// SPDX-License-Identifier: Apache-2.0
// The CLI and offline worker share plans, mappings and receipt checks.
import * as core from '@knolo/core';
import { eligible } from '../passage-plan.mjs';
import { check, record } from '../window-logic.mjs';
import { compare, firstOnly, present, question } from './map.mjs';
import { capture, encode } from './files.mjs';
import { targetFor, gitQuestion, worksheetImage } from './targets.mjs';

const pins = {
  skills: '1be1d3583d0fc9fbb7d34923d611a2a752edf2600672b55b3746b991a5edf501',
  trialatlas: '4c32c6ec7ee4f04214d767f7936ce7eef90315e1c7b76eac8e44eac3a6e1c6f3',
  slate: worksheetImage,
};
export const queries = ['CRLF fixtures', gitQuestion, 'quokka', 'PATHEXT shim'];

export function mounts({ images, policy }, companion, windowsFirst, sha, byteLimit = 1200) {
  check(byteLimit === 1200 || (companion === 'slate' && byteLimit === 1199));
  check(['trialatlas', 'slate', 'mirror'].includes(companion) && typeof windowsFirst === 'boolean');
  check(sha(policy) === '5193117425ca38a311831e83f98671c260bea6b1746d52b5fc6aa2d8b658ffd9');
  const order = windowsFirst ? ['skills', companion] : [companion, 'skills'];
  return order.map(imageId => {
    const name = imageId === 'mirror' ? 'skills' : imageId;
    const image = images[name], sha256 = sha(image), principal = 'box:reader';
    check(sha256 === pins[name]);
    const loaded = core.mountKnowledgeImageV5(image);
    const objects = eligible(core, loaded, policy, principal);
    const plan = { imageId, principal, sha256, stateRoot: loaded.stateRoot,
      maxExcerptBytes: companion === 'slate' ? byteLimit : 1024 };
    return { image, objects, policy, plan };
  });
}

function collect(query, sources, { hits, verified }, sha) {
  check(sources.length === verified.length);
  const pairs = verified.map((v, i) => {
    const { image, plan } = sources[i];
    // Reuse the worksheet's checks for image, IDs, roots, ranges and authorization.
    const need = v.now.returned.length ? v.now.returned : 'empty';
    check(record({ id: 'map', query, need }, v, plan.imageId, sha).ok);
    return { image, bundle: v.current };
  });
  const receipts = verified.map(v => v.result.receipts[0]);
  const response = { version: 1, hits, receipts };
  check(new Set(receipts.map(r => r.receiptId)).size === receipts.length);
  const reference = capture(query, response, pairs, sha);
  const initial = firstOnly(reference), paired = present(reference);
  const before = compare(reference, initial), after = compare(reference, paired);
  check(after.ok && after.matched === hits.length && !before.ok);
  return { reference, pairs, digest: sha(encode(reference)), initial, paired, before, after };
}

export async function search(sources, query, run, sha, scope) {
  check(query && query === question(query));
  const limit = sources.some(s => s.plan.imageId === 'slate') ? 2 : 3;
  const full = collect(query, sources, await run(limit, query), sha);
  const companion = sources.find(s => s.plan.imageId !== 'skills').plan.imageId;
  const target = targetFor(query, companion)?.imageId ?? scope ?? 'skills';
  const selected = sources.filter(s => s.plan.imageId === target);
  check(selected.length === 1);
  const only = collect(query, selected, await run(limit, query, [target]), sha);
  // Separate queries issue separate receipt IDs. Compare delivery, not those IDs.
  const delivery = list => JSON.stringify(list.filter(h => h.imageId === target)
    .map(({ objectId, start, end, excerpt }) => [objectId, start, end, excerpt]));
  check(delivery(full.paired.rows) === delivery(only.paired.rows));
  return { full, only, limit };
}
