// SPDX-License-Identifier: Apache-2.0
// A live search at each byte budget. The two reading windows share that response.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as core from '@knolo/core';
import { runReceiptCli } from '../node_modules/@knolo/cli/bin/receipt.mjs';
import { readerProgram } from '../study/readers.mjs';
import { readRule } from '../spots.mjs';
import { practice as task, passage as target, readWorksheet } from './lesson.mjs';
import { checkQuote } from '../quote/inspect.mjs';
import { verifyEvidence } from './evidence.mjs';
import { encode } from './files.mjs';
import { compare, present } from './map.mjs';
import { mounts } from './search.mjs';
import { reading, worksheet as query } from './targets.mjs';

function decision(reference, top) {
  const view = present(reference, top);
  assert.ok(compare(reference, view, top).ok);
  const result = readWorksheet(view.rows);
  if (result.state === 'missed') return 'outside window';
  if (result.state === 'short') {
    assert.equal(result.bytes, 162);
    assert.throws(() => readRule(view.rows[result.rank - 1].excerpt), { code: 'rule' });
    return '1 byte short';
  }
  assert.equal(result.state, 'ask');
  assert.deepEqual(result.pair, { left: 1, right: 4, site: 1 });
  for (const [marks, expected] of [['01', 'scan'], ['10', 'punch'], ['00', 'conflict'], ['?0', 'wait']]) {
    assert.equal(readWorksheet(view.rows, marks).simulated, expected);
  }
  return 'ask';
}

export async function classroom({ root, scratch, session, digest }, study) {
  const tools = study ? '0.2.5' : '0.2.2';
  const program = readerProgram(study ? join(root, 'study') : root, tools);
  const paths = { skills: join(root, 'windows.v5'), slate: join(root, 'files.v5') };
  const images = { skills: readFileSync(paths.skills), slate: readFileSync(paths.slate) };
  const policyPath = join(root, 'policy.json');
  const sources = mounts({ images, policy: readFileSync(policyPath) }, 'slate', true, digest);
  const active = sources.map(({ plan: { imageId: id, principal, sha256, stateRoot } }) =>
    ({ id, path: paths[id], policyPath, agents: ['reader'], principal, sha256, stateRoot }));
  const seen = new Set(), rows = [];
  for (const maxExcerptBytes of [1199, 1200]) {
    const config = join(scratch, maxExcerptBytes + '.json');
    const auditDir = join(scratch, 'audit-' + maxExcerptBytes);
    writeFileSync(config, encode({ agentId: 'reader', maxHits: 2, maxExcerptBytes, auditDir, mounts: active }),
      { mode: 0o600, flag: 'wx' });
    await session(config, async call => {
      for (const imageIds of [['skills', 'slate'], ['slate', 'skills']]) {
        const response = await call('knolo_search', { query, imageIds, limit: 2 });
        const { receipts, hits } = response;
        assert.deepEqual(receipts.map(r => r.imageId), imageIds);
        assert.deepEqual(hits.map(h => h.imageId), imageIds.flatMap(id => [id, id]));
        const pairs = [];
        for (const { imageId, receiptId } of receipts) {
          seen.add(receiptId);
          let bundle;
          await runReceiptCli(['export', receiptId, '--config', config, '--redact'],
            { cwd: scratch, homeDir: scratch, core, print: text => { bundle = Buffer.from(text + '\n'); } });
          pairs.push({ image: images[imageId], bundle });
        }
        await verifyEvidence(response, pairs, query);
        const { rank } = reading(target, hits, 4);
        const hit = hits[rank - 1], index = imageIds.indexOf('slate');
        assert.equal(rank, 2 * index + (study ? 2 : 1));
        assert.equal(hit.end, maxExcerptBytes);
        assert.ok(!hits.some(h => h.excerpt.includes(task.back)));
        const stdout = encode(hit);
        assert.ok(checkQuote({ stdout, ...pairs[index] }).matched);
        assert.equal(checkQuote({ stdout, ...pairs[1 - index] }).issue, 'different-receipt');
        const outcomes = [2, 4].map(n => decision({ query, response }, n));
        const whole = maxExcerptBytes === target.end ? 'ask' : '1 byte short';
        assert.deepEqual(outcomes, [rank > 2 ? 'outside window' : whole, whole]);
        rows.push([maxExcerptBytes, index ? 'Windows first' : 'Worksheet first', '#' + rank, ...outcomes].join(' | '));
      }
    }, program);
  }
  assert.equal(seen.size, 8);
  console.log('Live MCP 0.2.4 | Tools ' + tools + ' | 4 searches | 8 receipts verified and cited');
  console.log(query + ' | 2 hits per source | 4 worksheet quotes matched, 4 swapped receipts rejected');
  console.log('Byte cap | Request order | Rule rank | First 2 | First 4');
  console.log(rows.join('\n'));
  console.log('For back row ' + task.back + ', ask means inspect the upper-left site at cells 1 and 4.');
  console.log('Simulated replies | 01 scan | 10 punch | 00 conflict | ?0 wait');
}
