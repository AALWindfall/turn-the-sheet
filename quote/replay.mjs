// SPDX-License-Identifier: Apache-2.0
// Run from a trusted project copy after the root npm ci. The fixed files
// are materialized under our temporary directory only, with fixed names.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as core from '@knolo/core';
import { runReceiptCli } from '../node_modules/@knolo/cli/bin/receipt.mjs';
import { experiment } from './cases.mjs';
import { parse } from '../receipt-map/files.mjs';
import { python, records } from './data.mjs';

await replay(records, 'OpenAI Agents JS');
await replay(python, 'Microsoft Agent Framework Python');

async function replay(records, host) {
  const { runs, swapped, receipts, proposal } = experiment(records);
  const dir = mkdtempSync(join(tmpdir(), 'sheet-review-'));
  let n = 0;
  try {
    for (const item of records.manifest.runs) {
      for (const source of item.order) {
        const data = key => records.files.get(item.path + source + '.' + key + '.json');
        const pack = join(dir, n + '.v5');
        const bundle = join(dir, n + '.json');
        const fresh = { flag: 'wx', mode: 0o600 };
        writeFileSync(pack, records.files.get(source + '.v5'), fresh);
        writeFileSync(bundle, data('receipt'), fresh);
        for (const action of ['verify', 'cite']) {
          const checked = await runReceiptCli([action, bundle, '--pack', pack], { core, print() {} });
          assert.deepEqual(checked, parse(data(action)));
        }
        n++;
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
  assert.equal(n, receipts);
  console.log('Recorded %s example', host);
  const change = '#' + proposal.slice(2);
  console.log('%d distinct query exports verified and cited. No model or network.', n);
  const matched = key => runs[key].original.matched;
  const report = key => runs[key].original.issue || runs[key].original.bytes + ' bytes match';
  let before = 0, after = 0;
  for (const order of ['windows-first', 'policy-first', 'policy-only']) {
    const a = order + '/main', b = order + '/' + proposal;
    console.log('%s | original %s | %s %s', order, report(a), change, report(b));
    before += Number(matched(a));
    after += Number(matched(b));
    assert.equal(runs[b].changed.issue, 'different-text');
  }
  assert.equal(before, 2);
  assert.equal(after, 3);
  assert.equal(swapped.issue, 'different-receipt');
  console.log('Printed pairs matched %d/3 before and %d/3 with %s.', before, after, change);
  console.log('14-day edit rejected. Same 30-day quote with a different search rejected.');
}
