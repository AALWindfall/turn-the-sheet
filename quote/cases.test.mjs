// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { archive } from '../lab-archive.mjs';
import { encode, parse } from '../receipt-map/files.mjs';
import { experiment, restore } from './cases.mjs';
import { records, inputs } from './data.mjs';
import { checkQuote } from './inspect.mjs';

test('two SDK sessions on three configurations, with a valid but unrelated printed receipt', () => {
  const { runs, swapped, receipts } = experiment(records);
  assert.equal(receipts, 10);
  const original = runs['windows-first/main'];
  assert.equal(original.shown.quoteCheck.originalMatches, true);
  assert.equal(original.original.hits, 0);
  assert.equal(original.original.issue, 'empty-receipt');
  assert.equal(original.printed.name, 'skills');
  for (const [key, run] of Object.entries(runs)) {
    if (key === 'windows-first/main') continue;
    assert.equal(run.original.bytes, 55);
    assert.equal(run.original.matched, true);
    assert.equal(run.original.location, 'absent');
    assert.equal(run.changed.issue, 'different-text');
    assert.equal(run.changed.difference.returnedBytes, run.changed.difference.printedBytes);
    assert.equal(run.changed.difference.offset, run.shown.excerpt.indexOf('30'));
  }
  assert.equal(swapped.verified, 1);
  assert.equal(swapped.issue, 'different-receipt');
});

test('wrong image root with identical words, omitted positions and complete positions', () => {
  const { runs } = experiment(records);
  const { pair, shown } = runs['windows-first/pr4512'];
  const { receipt: r } = parse(pair.bundle);
  const { receipt: other } = parse(runs['windows-first/main'].pair.bundle);
  const position = { imageId: r.imageId, stateRoot: r.stateRoot, ...r.returned[0] };
  const inspect = p => checkQuote({ ...pair, stdout: encode({ ...shown, ...p }) });
  assert.equal(inspect(position).matched, true);
  assert.equal(inspect(position).location, 'complete');
  assert.equal(inspect({ ...position, stateRoot: other.stateRoot }).issue, 'different-state');
  assert.equal(inspect({}).location, 'absent');
});

test('all 42 files have pinned bytes, including stdout, the empty source and license', async () => {
  const entries = [...records.files].map(([name, data]) => ({ name, data }));
  assert.equal(entries.length, 42);
  assert.throws(() => archive([{ ...entries[0], name: '../../stdout.json' }], 'quote'));
  const full = archive(entries, 'quote');
  assert.equal(full.type, 'application/zip');
  assert(full.size > entries.reduce((total, item) => total + item.data.length, 0));
  for (const name of Object.keys(inputs)) {
    const broken = new Uint8Array(inputs[name]);
    broken[Math.floor(broken.length / 2)] ^= 1;
    assert.throws(() => restore({ ...inputs, [name]: broken }));
  }
  for (const file of ['windows-first/main/stdout.json', 'windows-first/main/skills.receipt.json',
    'windows-first/pr4512/support-policy.receipt.json', 'evidence.json']) {
    const recording = parse(inputs.recording);
    delete recording[file];
    assert.throws(() => restore({ ...inputs, recording: encode(recording) }));
  }
});
