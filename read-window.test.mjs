// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assess, cross } from './read-window.mjs';

const dig = (data) => createHash('sha256').update(data).digest('hex');
const note = JSON.parse(readFileSync(new URL('./window-plan.json', import.meta.url)));
const target = { ...note.cases[0].need[0], byRank: 1 };

test('distinguish a late answer from missing bytes, including identical-looking text from a different source', () => {
  const got = { objectId: target.objectId, start: 0, end: 1200 };
  const wrong = { ...got, objectId: 'other' };
  assert.equal(assess([target], [got]).ok, true);
  assert.equal(assess([target], [wrong]).issues[0].reason, 'absent');
  assert.equal(assess([target], [{ ...got, end: 1199 }]).issues[0].missing, 1);
  assert.equal(assess([target], [wrong, got]).issues[0].reason, 'late');
  assert.equal(assess([target], [wrong, { ...got, end: 1170 }]).issues[0].missing, 30);
  assert.equal(assess([target], [{ ...got, start: 1100 }]).issues[0].missing, 63);
  assert.equal(assess('empty', []).ok, true);
  assert.equal(assess('empty', [wrong]).ok, false);
  assert.throws(() => assess([{ objectId: target.objectId }], []));
  assert.throws(() => assess([], []));
  assert.throws(() => assess([target], [{ objectId: target.objectId }]));
  assert.equal(assess([target, { ...target, byRank: 2 }], [wrong, got]).issues.length, 1);
});

test('a gain cannot pay for a lost question, even at equal totals', () => {
  const row = (bits) => [...bits].map((b, i) => ({ id: 'Q' + i, ok: b === '1', bytes: i }));
  const result = cross([1, 2, 4], {
    before: [row('100'), row('110'), row('110')],
    after: [row('100'), row('101'), row('110')],
  });
  const cell = result.find((c) => c.before === 2 && c.after === 2);
  assert.deepEqual([cell.oldPass, cell.newPass], [2, 2]);
  assert.deepEqual(cell.lost, ['Q1']);
  assert.deepEqual(cell.gained, ['Q2']);
  assert.equal(cell.retains, false);
  assert.equal(result.find((c) => c.before === 2 && c.after === 4).retains, true);
  assert.equal(cross([1], { before: [row('000')], after: [row('000')] })[0].retains, false);
  assert.throws(() => cross([1], { before: [row('10')], after: [row('1')] }));
  assert.throws(() => cross([1], { before: [row('10')], after: [row('10').reverse()] }));
});

const cwd = fileURLToPath(new URL('.', import.meta.url));
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'sheet-window-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const file = join(dir, 'plan.json');
  const saved = join(dir, 'results');
  const plan = structuredClone(note);
  plan.limits = [1, 2];
  const run = (...args) => {
    writeFileSync(file, JSON.stringify(plan));
    return spawnSync(process.execPath, ['read-window.mjs', 'files.v5', 'policy.json', file, ...args], {
      cwd,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 120000,
    });
  };
  return { plan, run, saved };
}

test('run both real versions, keep every redacted bundle and refuse reuse of a directory', (t) => {
  const { run, saved } = fixture(t);
  const got = run('--keep', saved);
  assert.equal(got.status, 0, got.stderr);
  const report = JSON.parse(got.stdout);
  assert.equal(report.selected.retains, true);
  assert.equal(report.selected.newPass, 3);
  assert.equal(report.searches, 12);
  assert.equal(report.matrix.length, 4);
  assert.ok(!got.stdout.includes('paired observation'));
  assert.equal(report.firstRetaining, 2);
  assert.deepEqual(report.matrix[0].lost, ['RULE']);
  assert.equal(report.matrix[0].retains, false);
  assert.equal(report.runs[3].rows[0].ranks[0], 2);
  assert.deepEqual(JSON.parse(readFileSync(join(saved, 'report.json'))), report);
  assert.equal(readdirSync(saved).length, 13);
  for (const measurements of report.runs) {
    for (const r of measurements.rows) {
      const bytes = readFileSync(join(saved, r.file));
      const { receipt, redacted } = JSON.parse(bytes);
      assert.equal('sha256-' + dig(bytes), r.bundleSha256);
      assert.equal(receipt.queryResult.resultRoot, r.resultRoot);
      assert.equal(receipt.queryResult.plan.limit, measurements.limit);
      assert.equal(redacted.caller, true);
      assert.equal(receipt.caller, undefined);
    }
  }
  assert.equal(run('--keep', saved).status, 2);
});

test('a shortfall in both readers stays visible and strict mode can stop on it', (t) => {
  const { plan, run } = fixture(t);
  plan.limits = [1, 2];
  plan.maxExcerptBytes = 1199;
  const got = run();
  assert.equal(got.status, 0, got.stderr);
  const result = JSON.parse(got.stdout);
  assert.deepEqual(result.selected.unmet, ['RULE']);
  assert.equal(result.runs[0].rows[0].issues[0].missing, 1);
  assert.equal(run('--require-all').status, 1);
});

test('require a meaningful baseline before trusting the absence of losses', (t) => {
  const { plan, run } = fixture(t);
  plan.maxExcerptBytes = 100;
  const emptyOnly = run();
  assert.equal(emptyOnly.status, 1, emptyOnly.stderr);
  assert.equal(JSON.parse(emptyOnly.stdout).selected.baseline, false);
  plan.cases = plan.cases.filter((t) => t.need === 'empty');
  assert.equal(run().status, 0);
  plan.maxExcerptBytes = 1200;
  plan.cases = [structuredClone(note.cases[1])];
  plan.cases[0].query = note.cases[0].query;
  plan.after = 1;
  for (const flags of [[], ['--require-all']]) {
    const gainOnly = run(...flags);
    assert.equal(gainOnly.status, 1, gainOnly.stderr);
    assert.equal(JSON.parse(gainOnly.stdout).selected.baseline, false);
  }
});

test('unapproved input stops before any report or disclosure', (t) => {
  const { plan, run } = fixture(t);
  plan.limits = [1];
  plan.after = 1;
  for (const change of [
    (p) => {
      p.after = 5;
    },
    (p) => {
      p.limits = [1, 1];
    },
    (p) => {
      p.cases[0].need[0].byrank = 2;
    },
    (p) => {
      p.cases[2].id = p.cases[0].id;
    },
    (p) => {
      p.cases[0].need[0].end = 8000;
    },
    (p) => {
      p.cases[0].need[0].objectId = 'sha256-' + '0'.repeat(64);
    },
    (p) => {
      p.policySha256 = '0'.repeat(64);
    },
    (p) => {
      p.stateRoot = 'sha256-' + '0'.repeat(64);
    },
    (p) => {
      p.sha256 = '0'.repeat(64);
    },
    (p) => {
      p.cases[0].need = [];
    },
    (p) => {
      p.cases[0].query = '  ';
    },
    (p) => {
      p.cases[0].query = 'paired  observation';
    },
    (p) => {
      p.cases[1].query = '界'.repeat(1366);
    },
    (p) => {
      p.cases[0].query = 'private detail';
      p.before = 0;
    },
  ]) {
    const pristine = structuredClone(plan);
    change(plan);
    const bad = run();
    assert.equal(bad.status, 2, bad.stderr);
    assert.equal(bad.stdout, '');
    assert.ok(!/private detail|paired observation|sha256-|\.json:/.test(bad.stderr));
    Object.assign(plan, pristine);
  }
});

test('a formerly empty control that now returns a hit is a loss', (t) => {
  const { plan, run } = fixture(t);
  plan.after = 1;
  plan.cases = [{ id: 'MISSING', query: 'observation?', need: 'empty' }];
  const result = run();
  assert.equal(result.status, 1, result.stderr);
  const { runs, selected } = JSON.parse(result.stdout);
  assert.deepEqual(selected.lost, ['MISSING']);
  assert.equal(runs[0].rows[0].hits, 0);
  assert.equal(runs[2].rows[0].issues[0].reason, 'unexpected-hit');
});

test('two passages can survive a smaller limit if both deadlines hold', (t) => {
  const { plan, run } = fixture(t);
  const [rule, pause] = plan.cases;
  plan.limits = [1, 2, 4];
  plan.before = 4;
  plan.after = 2;
  plan.cases = [{ ...rule, need: [...rule.need, { ...pause.need[0], byRank: 4 }] }];
  const good = run();
  assert.equal(good.status, 0, good.stderr);
  const result = JSON.parse(good.stdout);
  assert.deepEqual(result.runs[2].rows[0].ranks, [1, 4]);
  assert.deepEqual(result.runs[4].rows[0].ranks, [2, 1]);
  assert.deepEqual([result.selected.oldBytes, result.selected.newBytes], [4800, 2400]);
  assert.equal(result.firstRetaining, 2);
  plan.cases[0].need[0].byRank = 1;
  const late = run();
  assert.equal(late.status, 1, late.stderr);
  assert.equal(JSON.parse(late.stdout).firstRetaining, null);
});

test('the dot in the blank-cell heading needs both UTF-8 bytes', (t) => {
  const { plan, run } = fixture(t);
  plan.cases = [{ ...plan.cases[1], need: [{ ...plan.cases[1].need[0], start: 68, end: 70 }] }];
  plan.after = 1;
  plan.limits = [1];
  plan.maxExcerptBytes = 69;
  const short = run();
  assert.equal(short.status, 1);
  const row = JSON.parse(short.stdout).runs[0].rows[0];
  assert.equal(row.bytes, 68);
  assert.equal(row.issues[0].missing, 2);
  plan.maxExcerptBytes = 70;
  assert.equal(run().status, 0);
  plan.cases[0].need[0].start = 69;
  assert.equal(run().status, 2);
});

test('a saved folder needs the independently approved digest, the exact exports and the same plan', (t) => {
  const { plan, run, saved } = fixture(t);
  plan.cases = [plan.cases[0], plan.cases[2]];
  plan.after = 1;
  const kept = run('--keep', saved);
  assert.equal(kept.status, 1, kept.stderr);
  const note = JSON.parse(kept.stdout);
  const path = join(saved, 'report.json');
  const original = readFileSync(path);
  const expected = dig(original);
  assert.ok(kept.stderr.includes(expected));
  assert.equal(note.searches, 8);
  assert.equal(note.firstPassing, 2);
  const again = (hash = expected) => run('--recheck', saved, hash);
  const good = again(expected.toUpperCase());
  assert.equal(good.status, 1, good.stderr);
  assert.deepEqual(JSON.parse(good.stdout), note);
  assert.match(good.stderr, /Rechecked all 8 saved receipts/);
  const failed = (result) => {
    assert.equal(result.status, 2, result.stderr);
    assert.equal(result.stdout, '');
    assert.ok(!result.stderr.includes(plan.cases[0].query));
  };
  failed(again('0'.repeat(64)));
  failed(run('--recheck', saved, expected, '--require-all'));
  failed(run('--recheck', saved, expected, '--keep', saved + '-copy'));
  const first = note.runs[0].rows[0];
  const file = join(saved, first.file);
  const exact = readFileSync(file);
  writeFileSync(file, Buffer.concat([exact, Buffer.from('\n')]));
  failed(again());
  writeFileSync(file, exact);
  const rewrite = () => {
    const bytes = JSON.stringify(note, null, 2) + '\n';
    writeFileSync(path, bytes);
    return dig(bytes);
  };
  // Even a self-consistent false report with a supplied digest must fail.
  note.selected.retains = true;
  failed(again(rewrite()));
  note.selected.retains = false;
  first.file = '../outside.json';
  failed(again(rewrite()));
  first.file = 'before-1-1.json';
  const replaced = readFileSync(join(saved, note.runs[2].rows[0].file));
  writeFileSync(file, replaced);
  first.bundleSha256 = 'sha256-' + dig(replaced);
  failed(again(rewrite()));
  writeFileSync(path, original);
  writeFileSync(file, exact);
  plan.after = 2;
  failed(again());
});

test('the first limit that keeps previous passes can still fail a strict plan', (t) => {
  const { plan, run, saved } = fixture(t);
  const [rule, pause] = plan.cases;
  plan.cases = [pause, { ...rule, id: 'BOTH', need: [...rule.need, ...pause.need] }];
  const run2 = run('--require-all', '--keep', saved);
  assert.equal(run2.status, 0, run2.stderr);
  const report = JSON.parse(run2.stdout);
  assert.equal(report.firstRetaining, 1);
  assert.equal(report.firstPassing, 2);
  const check = run('--require-all', '--recheck', saved, dig(readFileSync(join(saved, 'report.json'))));
  assert.equal(check.status, 0, check.stderr);
  assert.deepEqual(JSON.parse(check.stdout), report);
  plan.maxExcerptBytes = 1199;
  const short = run('--require-all');
  assert.equal(short.status, 1);
  assert.equal(JSON.parse(short.stdout).firstPassing, null);
});

test('the offline worksheet table agrees with all 18 fresh searches', () => {
  const html = readFileSync(join(cwd, 'Reading-window.html'), 'utf8');
  const code = /<script>(.*?)<\/script>/s.exec(html)[1];
  const pin = createHash('sha256').update(code).digest('base64');
  assert.ok(html.includes("script-src 'sha256-" + pin + "'"));
  assert.ok(html.includes("connect-src 'none'"));
  const data = JSON.parse(/<script type="application\/json" id="samples">(.*?)<\/script>/s.exec(html)[1]);
  assert.deepEqual(
    data.labels.mine,
    note.cases.map(({ id, query }) => ({ id, query }))
  );
  const fresh = spawnSync(
    process.execPath,
    ['read-window.mjs', 'files.v5', 'policy.json', 'window-plan.json'],
    {
      cwd,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 120000,
    }
  );
  assert.equal(fresh.status, 0, fresh.stderr);
  const { matrix, firstRetaining, firstPassing, accepted, ...report } = JSON.parse(fresh.stdout);
  const { before, after } = report.selected;
  report.selected = { before, after };
  assert.equal(accepted, true);
  assert.equal(firstPassing, 2);
  assert.equal(firstRetaining, 2);
  assert.equal(matrix.length, 9);
  assert.equal(report.searches, 18);
  for (const run of report.runs) for (const row of run.rows) delete row.bundleSha256;
  assert.deepEqual(data.mine, report);
});
