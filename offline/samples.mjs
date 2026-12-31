// SPDX-License-Identifier: Apache-2.0
// Only the recorded examples run here. Each verify/cite pair must match the
// saved output, including the digest of the original bytes and final newline.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { inspect } from '../receiver/inspect.mjs';
import { experiment, restore } from '../quote/cases.mjs';
import { originals } from '../quote/originals.mjs';
import { encode, parse } from '../receipt-map/files.mjs';
import { auditFiles } from '../receipt-map/memory.mjs';
import { replayWindows } from '../receipt-map/recording.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
const examples = 'order offset test symmetry unicode blank spots cross drift'.split(' ');

async function worksheet(read, verify) {
  const pin = parse(read('pin.json'));
  const image = read('files.v5');
  assert.deepEqual(pin, {
    sha256: hash(image),
    stateRoot: 'sha256-20588febb4d54f7d98ae1150f56d8033a2185e59895cf1ebfe2e99117e1ab8f2',
    guideSha256: hash(read('field-guide.md')),
  });
  assert.equal(pin.sha256, '9bd0f6c0649229f1d5f5b2b4e94ab12b4403ac86dfca3c0ae084fafc3a9e80c8');
  assert.equal(pin.guideSha256, 'be15f7b93ee81540cc5c3dccc03e506f73ff3669a38304004707bf63386a6c0c');
  const manifest = read('evidence.json');
  assert.equal(hash(manifest), '1e91cdf77913d4edcfd1b9b8cb22ac4df3baa155ef8b2ea3d4e3c5687ac169be');
  const entries = parse(manifest);
  assert.deepEqual(Object.keys(entries).sort(), examples.slice().sort());
  let reference;
  for (const key of examples) {
    const name = 'receipt-' + key + '.json';
    const bytes = read(name);
    const { filename, query, objectId, verify: proof, cite } = entries[key];
    assert.equal(name, filename);
    const { receipt } = parse(bytes);
    assert.equal(receipt.query, query);
    assert.deepEqual(receipt.returned.map(r => r.objectId), [objectId]);
    assert.deepEqual(await verify(image, bytes), { verify: proof, cite });
    if (key === 'spots') reference = bytes;
  }
  const saved = read('receiver/evidence.json');
  assert.equal(hash(saved), '5ca7699d7c1ce8a1cb1275b21b501d0f7b26f95b5d807ce39e22cd57f8919392');
  const runs = parse(saved);
  assert.deepEqual(Object.keys(runs).sort(), ['current.json', 'retest.json']);
  const current = read('receiver/current.json'), retest = read('receiver/retest.json');
  assert.deepEqual(await verify(image, current), runs['current.json']);
  assert.deepEqual(await verify(image, retest), runs['retest.json']);
  const result = await inspect([image, reference, current, retest], {
    sample: true, citation: Buffer.from(JSON.stringify(entries.spots.cite)),
  });
  assert.ok(result.citationChecked);
  const [before, after] = result.comparisons;
  assert.deepEqual([before.excerptEnd, before.parsed, before.rule.overlap, before.pair], [1199, false, 162, null]);
  assert.deepEqual([after.excerptEnd, after.parsed, after.rule.overlap, after.pair],
    [1200, true, 163, { left: 1, right: 4, site: 1 }]);
  assert.equal(after.text, before.text + '}');
  return { before, after };
}

async function quotes(read, verify, host) {
  const records = restore({
    recording: read(host === 'js' ? 'quote/recording.json' : 'quote/framework.json'),
    support: read('quote/support-policy.v5'),
    windows: read('windows.v5'), license: read('LICENSE'),
  }, host);
  const { runs, swapped, receipts, proposal } = experiment(records);
  for (const item of records.manifest.runs) {
    for (const id of item.order) {
      const get = part => records.files.get(item.path + id + '.' + part + '.json');
      const fresh = await verify(records.files.get(id + '.v5'), get('receipt'));
      assert.deepEqual(fresh.verify, parse(get('verify')));
      assert.deepEqual(fresh.cite, parse(get('cite')));
    }
  }
  const orders = ['windows-first', 'policy-first', 'policy-only'];
  const count = v => orders.filter(k => runs[k + '/' + v].original.matched).length;
  const before = count('main'), after = count(proposal);
  assert.deepEqual([receipts, before, after], [10, 2, 3]);
  assert.equal(swapped.issue, 'different-receipt');
  const { cases } = originals({ runs, proposal });
  assert.equal(cases.saved.ok, true);
  assert.equal(cases.receipt.issue, 'different-receipt');
  for (const variant of [cases.both, cases.ending]) {
    assert.ok(variant.matched && !variant.ok && !variant.reviewed.sameOutput);
  }
  assert.equal(cases.ending.reviewed.sameReceipt, true);
  assert.equal(cases.both.reviewed.sameReceipt, false);
  for (const k of orders) assert.equal(runs[k + '/' + proposal].changed.issue, 'different-text');
  return { before, after };
}

// The same in-memory receipt CLI as the browser replays both sources.
// Only display.rows may supply evidence to the worksheet decision.
async function classroom(read, ids) {
  const raw = read('offline/classroom.json');
  assert.equal(hash(raw), '2223257ce9a6c96dd52a43c5e4e4117ad04757b015332e0694d69c58c9c36de6');
  const data = parse(raw);
  const images = new Map([['slate', read('files.v5')], ['skills', read('windows.v5')]]);
  const states = [];
  for (const { capture, display, receipts } of data) {
    const original = encode(capture);
    const pairs = receipts.map(note => ({
      image: images.get(note.receipt.imageId), bundle: encode(note),
    }));
    const shown = encode(display);
    const result = await auditFiles({ original, digest: hash(original), display: shown, pairs, top: 2, lesson: true });
    const { delivery } = result;
    assert.ok(delivery.ok && delivery.verified === 2 && delivery.matched === 2);
    const { state, bytes, pair } = result.request;
    if (state === 'ask') assert.deepEqual(pair, { left: 1, right: 4, site: 1 });
    else assert.equal(pair, undefined);
    states.push([state, bytes]);
    for (const note of receipts) ids.add(note.receipt.receiptId);
  }
  assert.deepEqual(states, [['missed', 0], ['ask', 163], ['short', 162]]);
  return states;
}

export async function reviewExamples(read, verify, explain) {
  const ids = new Set();
  const check = async (image, bundle) => {
    const proof = await verify(image, bundle);
    const v = proof.verify;
    assert.ok(v.ok && v.redactedCaller && v.integrity === 'record-and-replay' && v.decision === 'allow');
    assert.ok(v.receiptId && !ids.has(v.receiptId));
    ids.add(v.receiptId);
    return proof;
  };
  explain('Check the original worksheet, guide, pin and recorded evidence.');
  const { before, after } = await worksheet(read, check);
  explain('Check the OpenAI Agents recording, both images and the license.');
  const q = await quotes(read, check, 'js');
  explain('Check the Microsoft Agent Framework Python recording, both images and the license.');
  const framework = await quotes(read, check, 'python');
  explain('Check the Windows recording, images and policy.');
  const w = await replayWindows(read, check);
  assert.equal(ids.size, 55);
  explain('Check offline/classroom.json from the same project ZIP as review.mjs.');
  const states = await classroom(read, ids);
  assert.equal(ids.size, 61);
  // All values printed here were checked before any success message.
  console.log('Offline replay | Knolo CLI 6.2.11 + Core 6.2.4 | %d recorded receipts verified and cited', ids.size);
  console.log('Worksheet | 1,199 bytes | %d/163 rule bytes | wait', before.rule.overlap);
  console.log('Worksheet | 1,200 bytes | %d/163 rule bytes | ask about the upper left of cells %d and %d',
    after.rule.overlap, after.pair.left, after.pair.right);
  console.log('Classroom | 2/2 rows matched each time | rule bytes in the first two hits');
  console.log('Windows first  %d/163 (%s) | Worksheet first  %d/163 (%s) | One byte less  %d/163 (%s)',
    states[0][1], states[0][0], states[1][1], states[1][0], states[2][1], states[2][0]);
  console.log('OpenAI Agents JS | printed pairs %d/3 to %d/3 with #4512 | edits and receipt swaps rejected',
    q.before, q.after);
  console.log('Microsoft Agent Framework Python | printed pairs %d/3 to %d/3 with #5132 | edits and receipt swaps rejected',
    framework.before, framework.after);
  console.log('Both hosts | another complete pair and a line-ending change pass quote checks but differ from the saved files');
  console.log('Windows | %d/%d to %d/%d with #4166 | kept %d Windows hits, excluded %d TrialAtlas hits',
    w.before, w.cases, w.after, w.cases, w.retained, w.excluded);
  console.log('No new searches. Receipt integrity does not establish the truth of a claim.');
}
