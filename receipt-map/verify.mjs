// SPDX-License-Identifier: Apache-2.0
// The caller independently pins the original MCP response. A per-image
// receipt can check its own rows, but cannot attest to the combined order.
import { createHash } from 'node:crypto';
import * as core from '@knolo/core';
import { runReceiptCli } from '../node_modules/@knolo/cli/bin/receipt.mjs';
import { check, record } from '../window-logic.mjs';
import { callerRedacted, capture, parse, perSource } from './files.mjs';
import { compare, question } from './map.mjs';
import { readWorksheet } from './lesson.mjs';
import { worksheet, worksheetImage } from './targets.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const copy = bytes => {
  check(bytes instanceof Uint8Array && bytes.byteLength);
  return new Uint8Array(bytes);
};

const utf8 = new TextEncoder();
// Accept only the v1 search fields. Never retain a host's extra caller or
// session metadata alongside an explicitly caller-redacted export.
const sourceFields = ['imageId', 'receiptId', 'stateRoot', 'planRoot', 'resultRoot', 'match'];
const hitFields = [...sourceFields, 'objectId', 'kind', 'start', 'end', 'excerpt'];
const hasFields = (item, names) => Object.keys(item).length === names.length &&
  names.every(name => Object.hasOwn(item, name));

async function source(stage, i, row, hits, query, { image, bundle }) {
  const note = parse(bundle);
  const { receipt: now } = note;
  check(note.type === 'openclaw-knolo-query-v1' && callerRedacted(note));

  // Only our local names reach the CLI. Even a bundle with a pack reference
  // is checked against the supplied bytes, never a registry or a cache.
  const { dir, pack, file } = await stage(i, image, bundle);
  const cli = action => runReceiptCli([action, file, '--pack', pack],
    { cwd: dir, homeDir: dir, core, print() {} });
  const proof = await cli('verify');
  const { imageId, receiptId } = row;
  const { byteSha256: sha256, stateRoot } = proof;
  check(proof.ok && proof.redactedCaller && proof.integrity === 'record-and-replay' &&
    proof.decision === 'allow' && proof.receiptId === receiptId);
  const { plan } = now.queryResult;
  check(Number.isSafeInteger(plan.limit) && plan.limit > 0 && plan.limit <= 1000 &&
    plan.kind === 'chunk' && plan.search === null && !plan.filters.length &&
    !plan.joins?.length && !plan.orderBy && plan.textQuery?.rank === 'relevance' &&
    plan.textQuery.terms.some(term => term.text.trim()) &&
    now.match === (hits.length ? plan.textQuery.mode : 'none'));

  // Use the full recorded list as the requirement, including zero hits.
  // record checks identities, roots, authorization, order and byte ranges.
  const result = { version: 1, receipts: [row], hits };
  const task = { query, need: hits.length ? now.returned : 'empty' };
  const { bundleSha256 } = record(task, { result, now, current: bundle }, imageId, sha);
  const objects = new Map(core.mountKnowledgeImageV5(image).objects.map(o => [o.id, o]));
  for (const hit of hits) {
    const object = objects.get(hit.objectId);
    check(hit.kind === 'chunk' && object.kind === 'chunk' && hit.start === 0 &&
      hit.end > 0 && hit.end <= object.bytes.length && typeof hit.excerpt === 'string' &&
      hit.excerpt.isWellFormed());
    const delivered = utf8.encode(hit.excerpt);
    check(delivered.length === hit.end && delivered.every((b, j) => b === object.bytes[j]));
  }
  const citation = await cli('cite');
  check(citation.bundleSha256 === bundleSha256 && citation.pack.byteSha256 === sha256 &&
    citation.pack.stateRoot === stateRoot);
  const info = { imageId, receiptId, sha256, stateRoot, bundleSha256, hits: hits.length };
  return { info, limit: plan.limit };
}

export async function verifyResponse(response, pairs, query, stage) {
  check(typeof query === 'string' && query && query.isWellFormed() &&
    query === query.normalize('NFKC').trim().replace(/\s+/gu, ' '));
  const { version, receipts, hits } = structuredClone(response);
  check(hasFields(response, ['version', 'receipts', 'hits']) && version === 1 &&
    Array.isArray(hits) && hits.length <= 1000 && hits.every(h => hasFields(h, hitFields)) &&
    Array.isArray(receipts) && receipts.length > 0 && receipts.length <= 8 &&
    receipts.every(r => hasFields(r, sourceFields)) && Array.isArray(pairs) && pairs.length === receipts.length);
  const groups = new Map();
  const ids = new Set();
  for (const { imageId, receiptId } of receipts) {
    check(typeof imageId === 'string' && /^[a-zA-Z0-9_.-]+$/.test(imageId) &&
      !groups.has(imageId) && !ids.has(receiptId));
    groups.set(imageId, []);
    ids.add(receiptId);
  }
  for (const hit of hits) groups.get(hit.imageId).push(hit);
  const inputs = pairs.map(({ image, bundle }) => ({ image: copy(image), bundle: copy(bundle) }));
  const sources = [];
  for (const [i, row] of receipts.entries()) {
    sources.push(await source(stage, i, row, groups.get(row.imageId), query, inputs[i]));
  }
  check(sources.every(s => s.limit === sources[0].limit));
  return sources.map(s => s.info);
}

// The CLI and worker share the input checks and report. Only the CLI reads files.
export async function audit(original, digest, top, { readPairs, readDisplay, verify, hint = () => {}, lesson = false }) {
  hint('The saved digest does not match capture.json. Check the search selected.', 'digest');
  check(original instanceof Uint8Array && typeof digest === 'string' && /^[a-f0-9]{64}$/i.test(digest) &&
    sha(original) === digest.toLowerCase());
  hint('Check capture.json. Use UTF-8 JSON, unique keys and 1 to 8 sources.', 'capture');
  const reference = parse(original);
  const { query, response, pins } = reference;
  check(query && question(query) === query && Array.isArray(pins) && pins.length >= 1 && pins.length <= 8 &&
    Array.isArray(response.receipts) && response.receipts.length === pins.length &&
    Array.isArray(response.hits) && response.hits.length <= 1000);
  const pairs = await readPairs(pins.length);
  hint('The file pins or capture format changed.', 'pins');
  check(Array.isArray(pairs) && pairs.length === pins.length);
  for (const [i, pair] of pairs.entries()) {
    const n = i + 1;
    hint('Check the JSON export for source ' + n + '.', 'bundle-json', n);
    const note = parse(pair.bundle);
    if (note?.type === 'openclaw-knolo-query-v1' && !callerRedacted(note)) {
      hint('Source ' + n + ' needs receipt export with --redact. Make a new capture and keep its new digest.',
        'redact', n);
      throw Error();
    }
  }
  hint('Check the capture format, requested search limit and configured cap.', 'pins');
  const { limits } = reference;
  const expected = capture(query, response, pairs, sha, limits);
  check(Object.keys(reference).length === Object.keys(expected).length && reference.version === expected.version);
  for (const [i, p] of pins.entries()) {
    hint('Source ' + (i + 1) + ' does not match the saved image and receipt digests.', 'pair', i + 1);
    check(Object.keys(p).length === 2 && p.image === expected.pins[i].image && p.bundle === expected.pins[i].bundle);
  }
  hint('Check the receipts, images and original hits. Include empty sources in response order.', 'evidence');
  await verify(response, pairs, query);
  const display = await readDisplay();
  hint('Use UTF-8 JSON without a BOM, with unique keys and integer offsets in display.json.', 'display-json');
  check(display instanceof Uint8Array);
  const view = parse(display);
  const report = { verified: pairs.length, ...compare(reference, view, top) };
  if (limits) report.limits = { ...limits, perSource: perSource(limits) };
  if (!lesson) return report;
  hint('Use the original worksheet question and pinned worksheet image.', 'worksheet');
  const index = response.receipts.findIndex(r => r.imageId === 'slate');
  check(query === worksheet && pins[index]?.image === worksheetImage);
  // Only the exact matched display reaches the reader. Never reopen a file
  // or complete the passage from the full search saved beside it.
  const request = report.ok ? readWorksheet(view.rows) : null;
  return { ok: request?.state === 'ask', delivery: report, request };
}
