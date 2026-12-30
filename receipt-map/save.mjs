// SPDX-License-Identifier: Apache-2.0
// Run at the trusted end, before sending a view to a recipient. All input
// paths come from the operator. Nothing in a document selects another file.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { file } from '../read-window.mjs';
import { capture, encode, evidenceFiles, parse } from './files.mjs';
import { present, question } from './map.mjs';
import { verifyEvidence } from './evidence.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const MiB = 1024 * 1024;
let hint = 'Use node receipt-map/save.mjs [--max-hits N] REQUEST.json RESPONSE.json NEW_DIR IMAGE.v5 BUNDLE.json [IMAGE.v5 BUNDLE.json ...]';
try {
  const args = process.argv.slice(2);
  let maxHits;
  if (args[0] === '--max-hits') {
    const value = args[1];
    assert.ok(/^[1-9][0-9]{0,3}$/.test(value) && Number(value) <= 1000);
    maxHits = Number(value);
    args.splice(0, 2);
  }
  const [req, res, dir, ...paths] = args;
  assert.ok(dir && !args.includes('--max-hits') && paths.length >= 2 && paths.length <= 16 && paths.length % 2 === 0);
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
  const pairs = imageIds.map((_, i) => {
    hint = 'Check the image and redacted query bundle for source ' + (i + 1) + '.';
    const image = file(paths[i * 2], 16 * MiB);
    const bundle = file(paths[i * 2 + 1], 4 * MiB);
    if (!limits) {
      const actual = parse(bundle).receipt.queryResult.plan.limit;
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
  files.push({ name: 'paired.json', data: encode(present(ref)) });
  assert.ok(files[0].data.length <= 4 * MiB && files.at(-1).data.length <= 4 * MiB);
  hint = 'Choose an unused, private output directory with an existing parent.';
  mkdirSync(dir, { mode: 0o700 });
  for (const { name, data } of files) writeFileSync(join(dir, name), data, { flag: 'wx', mode: 0o600 });
  console.log('Use --display with your actual host output. paired.json is a reference for a self-check only.');
  console.log('Keep the files private and save this capture.json SHA-256 separately.');
  console.log(hash(files[0].data));
} catch {
  console.error('Capture stopped. ' + hint);
  process.exitCode = 2;
}
