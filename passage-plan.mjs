// SPDX-License-Identifier: Apache-2.0
// Locate requirements before either reader runs. The CLI and the worker use
// the same committed policy, byte offsets and ambiguity checks.
import { check, isUtf8, json, lengthOf, prepare, shape } from './window-logic.mjs';

export class DraftError extends Error {
  constructor(hint, code = 'FORMAT') {
    super(hint);
    this.code = code;
  }
}
export function requireDraft(ok, hint, code) {
  if (!ok) throw new DraftError(hint, code);
}

// Core 6.2.4 policy v1 matches a principal, an action and an object kind.
// A search can return *any* chunk, not just the requested passages.
// Require access to both query and read, including for no-hit controls.
export function eligible(core, image, policyBytes, principal, locateAll = true) {
  const { knowledgePolicyRootV5, queryKnowledgeImageV5, evaluateKnowledgeQueryPolicyV5 } = core;
  requireDraft(![239, 187, 191].every((n, i) => policyBytes[i] === n),
    'The policy has a UTF-8 BOM. Review a BOM-free copy and pin its bytes.', 'POLICY_BOM');
  const policy = json(policyBytes);
  requireDraft(knowledgePolicyRootV5(policy) === image.commit.policyRoot,
    'The selected policy does not match the image.', 'POLICY');
  const chunks = image.objects.filter((o) => o.kind === 'chunk');
  requireDraft(!locateAll || chunks.length <= 1000,
    'More than 1,000 chunks. Use a reviewed object-ID plan instead.', 'COUNT');
  // The locator must check every chunk for duplicate occurrences. Larger,
  // explicit object-ID plans only use this query to establish kind access.
  const all = queryKnowledgeImageV5(image, 'FROM chunk LIMIT 1000');
  requireDraft(all.hits.length === Math.min(1000, chunks.length), 'Could not enumerate chunks.');
  for (const action of ['query', 'read']) {
    const result = evaluateKnowledgeQueryPolicyV5(image, all, policy, principal, action);
    requireDraft(chunks.length && result.decision === 'allow' && result.allowedHits.length === all.hits.length,
      'No exact match is available. Check the principal and both query and read permissions.', 'ACCESS');
  }
  return new Map(chunks.map((o) => [o.id, new Uint8Array(o.bytes)]));
}

// Work on bytes so that CRLF, BOM and canonically equivalent characters
// remain distinct. A prefix table also catches overlapping occurrences.
function matcher(needle) {
  const back = new Uint32Array(needle.length);
  for (let i = 1, j = 0; i < needle.length; i++) {
    while (j && needle[i] !== needle[j]) j = back[j - 1];
    if (needle[i] === needle[j]) j++;
    back[i] = j;
  }
  return function* matches(bytes) {
    for (let i = 0, j = 0; i < bytes.length; i++) {
      while (j && bytes[i] !== needle[j]) j = back[j - 1];
      if (bytes[i] === needle[j]) j++;
      if (j === needle.length) {
        yield i + 1 - j;
        j = back[j - 1];
      }
    }
  };
}

function locate(spec, objects, at) {
  shape(spec, ['quote', 'prefix', 'suffix', 'whole', 'byRank']);
  const { quote, prefix = '', suffix = '', whole = false, byRank } = spec;
  requireDraft(typeof whole === 'boolean' && [prefix, quote, suffix].every(
    (s) => typeof s === 'string' && !/[\ud800-\udfff]/u.test(s)
  ) && quote.length, at + 'Use a nonempty quote and exact Unicode context.');
  const matches = matcher(new TextEncoder().encode(prefix + quote + suffix));
  let found;
  for (const [objectId, bytes] of objects) {
    for (const offset of matches(bytes)) {
      requireDraft(!found,
        at + 'Ambiguous passage. Add an exact prefix or suffix to select one occurrence.', 'AMBIGUOUS');
      requireDraft(isUtf8(bytes), at + 'The matching chunk is not UTF-8 text.', 'UTF8');
      const start = offset + lengthOf(prefix);
      found = { objectId };
      if (!whole) Object.assign(found, { start, end: start + lengthOf(quote) });
      if (byRank !== undefined) found.byRank = byRank;
    }
  }
  requireDraft(found,
    at + 'No exact match. Check access, punctuation, line endings and adjacent context.', 'NOT_FOUND');
  return found;
}

export function draftPlan(core, digest, imageBytes, policyBytes, questions) {
  requireDraft(core, 'Install the locked root dependencies with npm ci --ignore-scripts.');
  const { mountKnowledgeImageV5, verifyKnowledgeImageV5 } = core;
  shape(questions, ['version', 'imageId', 'principal', 'limits', 'before', 'after', 'maxExcerptBytes', 'cases']);
  const { principal, cases } = questions;
  check(typeof principal === 'string' && principal.trim());
  check(Array.isArray(cases) && cases.length > 0 && cases.length <= 256);
  requireDraft(verifyKnowledgeImageV5(imageBytes).valid, 'The image did not verify.', 'IMAGE');
  const image = mountKnowledgeImageV5(imageBytes);
  const objects = eligible(core, image, policyBytes, principal);
  const tasks = cases.map((c, i) => {
    shape(c, ['id', 'query', 'need']);
    if (c.need === 'empty') return { ...c };
    check(Array.isArray(c.need) && c.need.length > 0 && c.need.length <= 64);
    const need = c.need.map((n, j) => locate(n, objects, 'Case ' + (i + 1) + ', passage ' + (j + 1) + '. '));
    return { id: c.id, query: c.query, need };
  });
  const draft = {
    ...structuredClone(questions), sha256: digest(imageBytes), stateRoot: image.stateRoot,
    policySha256: digest(policyBytes), cases: tasks,
  };
  // prepare expands whole chunks into ranges in place. Keep the reviewed
  // whole-chunk intent in the file for the next reader.
  let cause = 'Check the version, principal, image ID, allowed limits and selected counts.';
  try {
    prepare(structuredClone(draft), objects, (text) => { cause = text; });
  } catch {
    throw new DraftError(cause, cause.includes('NFKC') ? 'QUERY' : 'FORMAT');
  }
  return { plan: draft, objects };
}
