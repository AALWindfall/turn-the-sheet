// SPDX-License-Identifier: Apache-2.0
// Exercise the published commands in separate processes with only synthetic
// data. The receipt recipient needs the repository but no row or answer file.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('./proof.mjs', import.meta.url));
const source = (name) => fileURLToPath(new URL(name, import.meta.url));
const folder = mkdtempSync(join(tmpdir(), 'sheet-host-'));
const load = (name) => JSON.parse(readFileSync(join(folder, name), 'utf8'));
const save = (name, data) => writeFileSync(join(folder, name), JSON.stringify(data), { flag: 'wx' });
function run(args, input = '', error) {
  const result = spawnSync(process.execPath, [app, ...args], {
    cwd: folder,
    input,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 240000,
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, error ? 2 : 0, result.stderr);
  if (error) {
    assert.equal(result.stdout, '');
    assert.match(result.stderr, error);
    assert.doesNotMatch(result.stderr, /private-example/);
    return;
  }
  return JSON.parse(result.stdout);
}
try {
  const base = { back: '4 15 0 124', front: '1 24 0 145', dots: 6 };
  const initial = run(['issue', 'practice'], JSON.stringify(base));
  const pending = load('practice/private.json');
  assert.deepEqual(initial.report, pending);
  assert.equal(initial.partialConflict, null);
  const q = pending.question;
  const page = readFileSync(join(folder, 'practice', 'question.html'), 'utf8');
  assert.ok(page.includes(q.id));
  for (const hidden of [
    base.back,
    base.front,
    'stateRoot',
    'reconstructedFront',
    'explainPartial',
    'partialConflict',
  ])
    assert.ok(!page.includes(hidden));
  const answer = { ...q, format: 'turn-the-sheet/reply/1', marks: '011000' };
  save('reply.json', answer);
  const checked = run([
    'accept',
    'practice/private.json',
    'reply.json',
    '--report',
    'report.json',
    '--receipts',
    'proof',
  ]);
  const { report, live } = checked;
  assert.equal(checked.partialConflict, null);
  assert.equal(report.evaluation.reason, 'guard');
  assert.equal(report.evaluation.comparison, null);
  assert.deepEqual(report.evaluation.revisit, [{ cell: 1, site: 4 }]);
  assert.deepEqual(load('report.json'), report);
  assert.deepEqual(run(['review', 'report.json']).report, report);
  // A partial conflict is a fresh private explanation. The versioned report
  // still contains only the original decision and the unanswered positions.
  const certain = [{ cell: 1, site: 4 }];
  const opposed = [
    { cell: 1, site: 1 },
    { cell: 3, site: 5 },
    { cell: 4, site: 1 },
  ];
  const partials = [
    ['011?00', { reason: 'fixed', certain, opposed: [] }, 3],
    ['10?010', { reason: 'split', certain: [], opposed }, 2],
    ['10?000', { reason: 'both', certain, opposed }, 2],
    ['10?110', null, 2],
  ];
  const reports = partials.map(([marks, expected, cell], i) => {
    const file = 'partial-' + i + '.json';
    const saved = 'partial-report-' + i + '.json';
    save(file, { ...answer, marks });
    const accepted = run(['accept', 'practice/private.json', file, '--report', saved]);
    const stored = load(saved);
    assert.deepEqual(accepted.partialConflict, expected);
    assert.deepEqual(stored, accepted.report);
    assert.equal(Object.hasOwn(stored, 'partialConflict'), false);
    assert.deepEqual(stored.evaluation, {
      findings: [i === 0 ? 'scan' : 'punch', 'wait'],
      reason: 'partial',
      decision: 'wait',
      revisit: [{ cell, site: 5 }],
      comparison: null,
    });
    return stored;
  });
  const reopened = run(['review', 'partial-report-2.json']);
  assert.deepEqual(reopened.report, reports[2]);
  assert.deepEqual(reopened.partialConflict, partials[2][1]);
  const lines = (jobs) => jobs.map((j) => JSON.stringify(j)).join('\n') + '\n';
  const mixed = run(['batch'], lines([report, ...reports, pending]));
  assert.deepEqual(mixed.jobs, [report, ...reports, pending]);
  assert.deepEqual(mixed.partialConflicts, [null, ...partials.map((p) => p[1]), null]);
  console.log(
    'Partial replies kept their original reports. Accept, review and batch agreed on private warnings.'
  );
  run(['batch'], linesForOverflow(), /too many jobs/);
  function linesForOverflow() {
    return (JSON.stringify(base) + '\n').repeat(129);
  }
  assert.deepEqual(readdirSync(join(folder, 'proof')).sort(), [
    'receipt-cross.json',
    'receipt-drift.json',
    'receipt-spots.json',
  ]);
  for (const name of readdirSync(join(folder, 'proof'))) {
    const text = readFileSync(join(folder, 'proof', name), 'utf8');
    for (const secret of [q.id, base.front, base.back, '"marks"', '"evaluation"'])
      assert.ok(!text.includes(secret));
  }
  assert.deepEqual(run(['audit', 'proof']).live, live);
  console.log(
    'A separate recipient reproduced the three citations with only the query files and this edition.'
  );
  const compare = (a, b) => run(['compare', source('files.v5'), a, b]);
  const original = source('receipt-spots.json');
  assert.equal(compare(original, 'proof/receipt-spots.json').status, 'same-read');
  assert.equal(compare(original, 'proof/receipt-cross.json').status, 'different-context');
  const changed = compare(source('study/tools-0.2.2.json'), source('study/tools-0.2.5.json'));
  assert.equal(changed.status, 'review-return');
  assert.equal(changed.firstDifference, 1);
  assert.equal(changed.details.firstTermDifference, 5);
  assert.equal(changed.details.firstHitDifference, 1);
  assert.equal(changed.details.returnChange, 'object');
  assert.equal(changed.citations.length, 2);
  assert.ok(!JSON.stringify(changed).includes('both ends'));
  // The locked CLI permits a shorter read. The host must still flag it.
  const shorter = load('proof/receipt-spots.json');
  shorter.receipt.returned[0].end--;
  save('private-example.json', shorter);
  const sliced = compare(original, 'private-example.json');
  assert.equal(sliced.status, 'review-return');
  assert.deepEqual(sliced.changes, ['returned']);
  assert.equal(sliced.details.returnChange, 'range');
  assert.equal(sliced.details.firstHitDifference, null);
  assert.equal(sliced.sameRead, false);
  run(['compare', source('practice.pef'), original, original], undefined, /verifiable/);
  run(['compare', source('files.v5'), original, 'report.json'], undefined, /verifiable/);
  console.log('Compared live and archived queries, held a changed first hit and rejected invalid inputs.');
  const large = {
    back: ['78', '8', ...Array(60).fill('0'), '1', '12345678'].join(' '),
    front: Array(64).fill('0').join(' '),
    dots: 8,
  };
  const batch = [report, large, { back: '0 1 0 1', dots: 6 }, ...Array(125).fill(base)];
  const { jobs, partialConflicts } = run(['batch'], lines(batch));
  assert.equal(jobs.length, 128);
  assert.deepEqual(partialConflicts, Array(128).fill(null));
  assert.deepEqual(jobs[0], report);
  assert.equal(jobs[1].question.width, 64);
  assert.equal(jobs[1].evaluation.decision, 'ask');
  assert.equal(jobs[2].evaluation.decision, 'realign');
  assert.equal(new Set(jobs.map((x) => x.question.id)).size, 128);
  assert.ok(jobs.slice(3).every((j) => j.evaluation.decision === 'ask'));
  run(['batch', '--receipts', 'withheld'], lines([base, { back: 'private-example', dots: 6 }]), /line 2/);
  assert.equal(existsSync(join(folder, 'withheld')), false);
  save('edited.json', { ...report, evaluation: { ...report.evaluation, decision: 'scan' } });
  run(['review', 'edited.json'], undefined, /inconsistent/);
  console.log('A full batch, a bad second line with no output and a forged decision behaved as expected.');
} finally {
  rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
}
