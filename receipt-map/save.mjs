// SPDX-License-Identifier: Apache-2.0
// Run at the trusted end, before sending a view to a recipient. All input
// paths come from the operator. Nothing in a document selects another file.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { archive } from '../lab-archive.mjs';
import { file } from '../read-file.mjs';
import { callerRedacted, capture, encode, evidenceFiles, parse } from './files.mjs';
import { present, question } from './map.mjs';
import { verifyEvidence } from './evidence.mjs';
import { referenceCode } from './reference.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const MiB = 1024 * 1024;
let hint = 'Use node receipt-map/save.mjs [--max-hits N] [--display FILE [--top N]] REQUEST.json RESPONSE.json NEW_DIR IMAGE.v5 BUNDLE.json [IMAGE.v5 BUNDLE.json ...]';

// Preserve the actual bytes, including a host's omissions or wrong pairings.
// Only the two display shapes understood by the checker may enter the archive.
function outgoing(path) {
  hint = 'Supply the actual outgoing display. The generated paired.json is for self-checks only.';
  assert.notEqual(basename(path).toLowerCase(), 'paired.json');
  hint = 'Check the display file. Use UTF-8 JSON up to 4 MiB, with only the display fields.';
  const bytes = file(path, 4 * MiB);
  const view = parse(bytes);
  const fields = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
  const text = value => typeof value === 'string';
  const source = value => text(value.imageId) && text(value.receiptId);
  assert.ok(question(view?.query));
  if (fields(view, ['query', 'paths', 'receiptId'])) {
    assert.ok(text(view.receiptId) && Array.isArray(view.paths) && view.paths.length <= 1000 && view.paths.every(text));
  } else {
    const pair = ['imageId', 'receiptId'];
    const row = [...pair, 'objectId', 'start', 'end', 'excerpt'];
    assert.ok(fields(view, ['query', 'sources', 'rows']));
    assert.ok(Array.isArray(view.sources) && view.sources.length <= 8 &&
      view.sources.every(s => fields(s, pair) && source(s)));
    assert.ok(Array.isArray(view.rows) && view.rows.length <= 1000 &&
      view.rows.every(r => fields(r, row) && source(r) && text(r.objectId) && text(r.excerpt) &&
        Number.isSafeInteger(r.start) && Number.isSafeInteger(r.end)));
  }
  return bytes;
}

try {
  const args = [], flags = new Map();
  for (let i = 2; i < process.argv.length; i++) {
    const key = process.argv[i];
    if (!key.startsWith('--')) {
      args.push(key);
      continue;
    }
    const value = process.argv[++i];
    assert.ok(value && !value.startsWith('-') && !flags.has(key));
    if (key === '--display') flags.set(key, value);
    else {
      assert.ok((key === '--max-hits' || key === '--top') && /^[1-9][0-9]{0,3}$/.test(value) && +value <= 1000);
      flags.set(key, Number(value));
    }
  }
  const [req, res, dir, ...paths] = args;
  const maxHits = flags.get('--max-hits'), top = flags.get('--top');
  assert.ok(dir && paths.length >= 2 && paths.length <= 16 && paths.length % 2 === 0);
  assert.ok(top === undefined || flags.has('--display'));
  const display = flags.has('--display') ? outgoing(flags.get('--display')) : undefined;
  hint = 'Use explicit knolo_search arguments with query, imageIds in request order and the original per-pack limit.';
  const request = parse(file(req, 64 * 1024));
  assert.deepEqual(Object.keys(request).sort(), ['imageIds', 'limit', 'query']);
  const { query, imageIds, limit } = request;
  assert.ok(question(query) && Array.isArray(imageIds) && imageIds.length * 2 === paths.length);
  assert.ok(Number.isSafeInteger(limit) && limit > 0 && limit <= 1000);
  hint = 'Check the MCP result, the order of its sources and the text copy if present.';
  const result = parse(file(res, 8 * MiB));
  let response = result;
  if (Object.hasOwn(result, 'structuredContent')) {
    assert.ok(result.isError === undefined || result.isError === false);
    response = result.structuredContent;
    if (Object.hasOwn(result, 'content')) {
      assert.ok(Array.isArray(result.content) && result.content.length === 1 &&
        result.content[0].type === 'text' && typeof result.content[0].text === 'string');
      assert.deepEqual(parse(result.content[0].text), response);
    }
  }
  assert.deepEqual(Object.keys(response).sort(), ['hits', 'receipts', 'version']);
  assert.deepEqual(response.receipts.map(r => r.imageId), imageIds);
  assert.ok(response.hits.length <= 1000);
  const limits = maxHits === undefined ? undefined : { requested: limit, maxHits };
  const sizeHint = 'Reduce the delivery size to fit the 16 MiB ZIP export limit.';
  let remaining = 16 * MiB - (display?.length ?? 0);
  const pairs = imageIds.map((_, i) => {
    hint = 'Check the image and redacted query bundle for source ' + (i + 1) + '.';
    const image = file(paths[i * 2], 16 * MiB);
    const bundle = file(paths[i * 2 + 1], 4 * MiB);
    if (display) {
      remaining -= image.length + bundle.length;
      if (remaining <= 0) {
        hint = sizeHint;
        assert.fail();
      }
    }
    const note = parse(bundle);
    if (note?.type === 'openclaw-knolo-query-v1' && !callerRedacted(note)) {
      hint = 'Source ' + (i + 1) + ' needs a query export made with receipt export --redact.';
      assert.fail();
    }
    if (!limits) {
      const actual = note.receipt.queryResult.plan.limit;
      hint = 'Search limit differs for source ' + (i + 1) +
        '. Keep the original request. If the adapter capped it, supply --max-hits from its trusted config.';
      assert.equal(actual, limit);
    }
    return { image, bundle };
  });
  hint = 'Check the original request, supplied cap and each source’s exported search plan.';
  const ref = capture(query, response, pairs, hash, limits);
  hint = 'The local check could not bind every source, hit and exact excerpt to its export.';
  await verifyEvidence(response, pairs, ref.query);
  const files = evidenceFiles(ref, pairs);
  const paired = encode(present(ref));
  assert.ok(files[0].data.length <= 4 * MiB && paired.length <= 4 * MiB);
  const digest = hash(files[0].data);
  let delivery, code;
  if (display) {
    hint = sizeHint;
    files.push({ name: 'display.json', data: display });
    delivery = new Uint8Array(await archive(files, 'map').arrayBuffer());
    code = referenceCode(digest, top);
  }
  files.push({ name: 'paired.json', data: paired });
  if (delivery) files.push({ name: 'delivery.zip', data: delivery });
  hint = 'Choose an unused, private output directory with an existing parent.';
  mkdirSync(dir, { mode: 0o700 });
  for (const { name, data } of files) writeFileSync(join(dir, name), data, { flag: 'wx', mode: 0o600 });
  if (!display) console.log('Use --display with your actual host output. paired.json is a reference for a self-check only.');
  console.log('Keep the files private and save this capture.json SHA-256 separately.');
  console.log(digest);
  if (delivery) {
    console.log('Send this code separately from delivery.zip. The recipient must still check the display.');
    console.log(code);
  }
} catch {
  console.error('Capture stopped. ' + hint);
  process.exitCode = 2;
}
