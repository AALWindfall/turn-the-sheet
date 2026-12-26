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
  const q = pending.question;
  const page = readFileSync(join(folder, 'practice', 'question.html'), 'utf8');
  assert.ok(page.includes(q.id));
  for (const hidden of [base.back, base.front, 'stateRoot', 'reconstructedFront'])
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
  assert.equal(report.evaluation.reason, 'guard');
  assert.equal(report.evaluation.comparison, null);
  assert.deepEqual(report.evaluation.revisit, [{ cell: 1, site: 4 }]);
  assert.deepEqual(load('report.json'), report);
  assert.deepEqual(run(['review', 'report.json']).report, report);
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
  const large = {
    back: ['78', '8', ...Array(60).fill('0'), '1', '12345678'].join(' '),
    front: Array(64).fill('0').join(' '),
    dots: 8,
  };
  const batch = [report, large, { back: '0 1 0 1', dots: 6 }, ...Array(125).fill(base)];
  const lines = (jobs) => jobs.map((j) => JSON.stringify(j)).join('\n') + '\n';
  const { jobs } = run(['batch'], lines(batch));
  assert.equal(jobs.length, 128);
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
