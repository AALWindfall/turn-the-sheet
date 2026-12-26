// SPDX-License-Identifier: Apache-2.0
// One task, one approved fallback. The caller verifies and cites each search
// first. The host still has to establish that it got the rule it needs.
import { parseRow, RowError } from './slate.mjs';
import { sameResult } from './receipt-diff.mjs';
import { atSite } from './drift.mjs';
import { reviewRules, openReview, makeReply, acceptReply } from './crosscheck.mjs';
import { readerPositions } from './reader.mjs';

export const routeQueries = Object.freeze({
  tools: 'Which paired observation can test both ends?',
  short: 'paired observation',
  cross: 'independent crosscheck',
  control: 'Can counting drift by one cell?',
});

function requireCard(condition) {
  if (!condition) throw new RowError('incomplete or inconsistent card', 'recovery');
}

export function cardTexts(image, evidence) {
  const decode = new TextDecoder('utf-8', { fatal: true });
  return Object.fromEntries(
    Object.values(evidence).map(({ objectId }) => {
      const card = image.objects.find((o) => o.id === objectId);
      requireCard(card?.kind === 'chunk');
      return [objectId, decode.decode(card.bytes)];
    })
  );
}

// Replay only. A receipt records the search, not a subsequent get. Obtain
// the bytes from the pinned image itself in the absence of a live MCP call.
export function recordedGet(note, { documents, pin }) {
  const objectId = note.receipt.returned[0]?.objectId;
  requireCard(Object.hasOwn(documents, objectId));
  const content = documents[objectId];
  return {
    imageId: 'slate',
    objectId,
    kind: 'chunk',
    stateRoot: pin.stateRoot,
    content,
    start: 0,
    end: new TextEncoder().encode(content).length,
  };
}

function bindCard(query, { note, doc, bundleSha256, file }, catalog) {
  const { pin, evidence, guide, policy } = catalog;
  const r = note?.receipt;
  requireCard(
    r?.query === query &&
      /^qr_[0-9a-f]{24}$/u.test(r.receiptId) &&
      /^sha256-[0-9a-f]{64}$/u.test(bundleSha256) &&
      note.version === 'knolo-receipt-bundle-v1' &&
      note.type === 'openclaw-knolo-query-v1' &&
      policy &&
      sameResult(note.policy, policy) &&
      r.imageId === 'slate' &&
      r.hitCount === 1 &&
      r.byteSha256 === pin.sha256 &&
      r.stateRoot === pin.stateRoot &&
      r.queryResult?.stateRoot === pin.stateRoot &&
      r.queryResult.plan?.limit === 1 &&
      r.authorization?.decision === 'allow' &&
      note.principal === 'box:reader' &&
      note.redacted?.caller === true &&
      sameResult(note.pack, { byteSha256: pin.sha256, stateRoot: pin.stateRoot })
  );
  requireCard(doc && sameResult(doc, recordedGet(note, catalog)));
  const { objectId, start, end, content } = doc;
  requireCard(
    sameResult(r.queryResult.hits, [{ objectId, kind: 'chunk' }]) &&
      sameResult(r.returned, [{ objectId, start, end }])
  );
  const index = Object.values(evidence).findIndex((entry) => entry.objectId === objectId);
  const header = /^source: cards\/field-guide\.md\nlocator: lines \d+-\d+\n\n/u.exec(content);
  requireCard(index >= 0 && header);
  const body = content.slice(header[0].length);
  requireCard(body === guide[index]);
  const receipt = { receiptId: r.receiptId, bundleSha256 };
  if (file) receipt.file = file;
  return { card: Object.keys(evidence)[index], body, query, objectId, start, end, receipt };
}

export async function recoverRules(read, catalog, { retry = true } = {}) {
  const trace = [];
  const cards = [];
  const references = {};
  async function take(key, expected, canRetry = false) {
    const query = routeQueries[key];
    const { card, body, ...source } = bindCard(query, await read(key, query), catalog);
    const action = card === expected ? 'use' : canRetry ? 'retry' : 'hold';
    trace.push({ key, card, action, ...source });
    if (action === 'use') {
      cards.push(body);
      // A different query can find the same card. Keep the actual search
      // citation for this simulation, separate from the standard handoff.
      references[card === 'spots' ? 'primary' : card] = {
        objectId: source.objectId,
        pack: { byteSha256: catalog.pin.sha256, stateRoot: catalog.pin.stateRoot },
        bundleSha256: source.receipt.bundleSha256,
      };
    }
    return action;
  }
  let first = await take('tools', 'spots', retry);
  if (first === 'retry') first = await take('short', 'spots');
  if (first !== 'use' || (await take('cross', 'cross')) !== 'use' || (await take('control', 'drift')) !== 'use')
    return { status: 'hold', trace };
  return { status: 'ready', trace, rules: reviewRules(...cards), references };
}

// The last cell is a real neighbouring mark in this simulation. Observations
// are made on the back, independently of the expected reading on the front.
export function simulatePaper(index, rules, references) {
  const mixed = index === 4;
  const paper = parseRow(mixed ? '1 2 4 0 0 1' : '124 0 15 4 1', 6);
  const input = mixed
    ? { back: '1 2 4 0 0', front: '0 0 1 5 4', dots: 6, strict: true }
    : { back: '4 15 0 124', front: '1 24 0 145', dots: 6 };
  const plan = openReview(input, rules, references, '0'.repeat(32));
  const question = plan.question;
  const shifted = index === 2 || mixed;
  const marks = [];
  const positions = readerPositions(question).map(({ cell, site, index: slot }) => {
    const actual = shifted ? cell + 1 : index === 3 ? question.width + 1 - cell : cell;
    const inverted = (index === 1 && slot < 2) || (mixed && slot === 3);
    const bit = atSite(paper, actual, site);
    marks[slot] = inverted ? (bit === '1' ? '0' : '1') : bit;
    return { actual, cell, site, inverted };
  });
  const reply = makeReply(question, marks.join(''));
  const { evaluation } = acceptReply(plan, reply, rules, references);
  return { paper, question, shifted, positions, marks: reply.marks, evaluation };
}
