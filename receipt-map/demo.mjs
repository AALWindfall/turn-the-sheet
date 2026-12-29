// SPDX-License-Identifier: Apache-2.0
// Real published MCP over stdio. The recordings in recording.json are separate.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stdio } from '../mcp-scope.mjs';
import { mounts, queries, search } from './search.mjs';
import { encode, evidenceFiles } from './files.mjs';
import { question } from './map.mjs';
import { verifyEvidence } from './evidence.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');

function save(dir, run) {
  mkdirSync(dir, { mode: 0o700 });
  const files = evidenceFiles(run.reference, run.pairs);
  files.push({ name: 'display.json', data: encode(run.paired) });
  files.push({ name: 'first.json', data: encode(run.initial) });
  for (const { name, data } of files) writeFileSync(join(dir, name), data, { flag: 'wx', mode: 0o600 });
  console.log('Saved the two-source example. Keep these files private. Retain this capture SHA-256 separately.');
  console.log(run.digest);
}

export async function demo(local, dir, input) {
  const read = name => readFileSync(join(local.root, name));
  const data = { policy: read('policy.json'),
    images: { skills: read('windows.v5'), trialatlas: read('trialatlas.v5') } };
  const cases = input === undefined ? queries : [question(input)];
  const live = stdio(local, '0.2.5');
  let sample, printed = 0, paired = 0, windows = 0, verified = 0;
  for (const first of [false, true]) {
    const sources = mounts(data, 'trialatlas', first, sha);
    await live(sources, async run => {
      for (const [i, query] of cases.entries()) {
        const { full, only } = await search(sources, query, run, sha);
        for (const { reference, pairs } of [full, only]) {
          verified += (await verifyEvidence(reference.response, pairs, query)).length;
        }
        const counts = full.before.matched + '/' + full.before.expected;
        const label = input === undefined ? query : 'custom question';
        console.log((first ? 'Windows' : 'TrialAtlas') + ' first | ' + label +
          ' | first receipt covers ' + counts + ' IDs | both: ' + full.after.matched +
          ' hits, 2 sources | Windows only: ' + only.after.matched + ' hits');
        printed += full.before.matched;
        paired += full.after.matched;
        windows += only.after.matched;
        if (!first && (cases.length === 1 || i === 1)) sample = full;
      }
    });
  }
  if (input === undefined) assert.deepEqual([printed, paired, windows, verified], [11, 22, 16, 24]);
  console.log('MCP 0.2.4 | Tools 0.2.5 | ' + verified + ' receipts verified and cited. ' +
    'First receipt: ' + printed + ' IDs. Per source: ' + paired + ' hits. Windows only: ' + windows + ' hits.');
  if (dir) save(dir, sample);
}
