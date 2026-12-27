// SPDX-License-Identifier: Apache-2.0
// Labels and original search records by jajazpua, ChangeProof, Apache-2.0.
// Read five local files from pilots/knolo-294 at the commit below. Never import code from the pilot.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const revision = '2dda2e478dc3444a85d601c6a4fe0eeecadcd7a0';
const hashes = {
  'evidence/pin.json': '2a274add753cf3f21df8fb4dddf62e1522746b6a07b532851e1ef001e8760cae',
  'evidence/policy.json': '5193117425ca38a311831e83f98671c260bea6b1746d52b5fc6aa2d8b658ffd9',
  'evidence/files.v5': 'a0e2d7bc65657a59d650022cc9c7b999826d7bd8a089171e6f0696428b1882df',
  'search/queries.json': 'ccf82697dd5b90a882d4fe99af23df7b2fa777948f499361caf8f2efa1cfb6a4',
  'search/results.json': 'b4445268b62585f5f11e72103d3a875bf60cc55e444effec053904ca9f80f261',
};
const sha = (data) => createHash('sha256').update(data).digest('hex');
const [pilot, output, reviewed, digest] = process.argv.slice(2);
const replaying = output === '--recheck';

function verified(name) {
  const path = join(pilot, name);
  const stat = lstatSync(path);
  assert.ok(stat.isFile() && stat.size < 1024 * 1024);
  const data = readFileSync(path);
  assert.equal(sha(data), hashes[name]);
  return data;
}

function compare(report, reference) {
  assert.equal(report.searches, 800);
  assert.equal(report.matrix.length, 64);
  const old8 = report.runs.find((r) => r.side === 'before' && r.limit === 8);
  assert.equal(old8.rows.length, 50);
  for (const [i, r] of old8.rows.entries()) {
    const item = reference.rows[i];
    assert.equal(r.id, item.id);
    assert.equal(r.match, item.raw.match);
    assert.equal(r.resultRoot, item.raw.resultRoot);
    assert.equal(r.hits, item.raw.hits.length);
    const position = item.raw.hits.indexOf(item.expected) + 1;
    assert.deepEqual(r.ranks, item.expected === null ? [] : [position || null]);
    assert.equal(r.ok, item.expected === null ? r.hits === 0 : position > 0);
  }
  const get = (a, b) => report.matrix.find((p) => p.before === a && p.after === b);
  assert.deepEqual(get(1, 1).lost, ['Q12']);
  assert.deepEqual(get(1, 1).gained, ['Q20', 'Q37']);
  assert.deepEqual([get(3, 3).oldPass, get(3, 3).newPass], [42, 42]);
  assert.deepEqual(get(3, 3).lost, ['Q35']);
  assert.deepEqual(get(3, 3).gained, ['Q30']);
  assert.equal(report.firstRetaining, 4);
  assert.equal(report.firstPassing, 4);
  assert.equal(get(8, 4).retains, true);
  assert.equal(get(8, 4).oldPass, 43);
  assert.equal(get(8, 4).newPass, 43);
  assert.deepEqual([get(8, 4).oldBytes, get(8, 4).newBytes], [149843, 103436]);
}

// Read only data. Do not execute any script from the viewer.
function compareViewer(report, questions, reference) {
  const html = readFileSync(new URL('./Reading-window.html', import.meta.url), 'utf8');
  const page = JSON.parse(/<script type="application\/json" id="samples">(.*?)<\/script>/s.exec(html)[1]);
  assert.deepEqual(page.labels.fifty, questions);
  const source = page.fifty;
  for (const key of ['planSha256', 'imageSha256', 'maxExcerptBytes', 'limits', 'searches', 'strict']) {
    assert.deepEqual(source[key], report[key]);
  }
  const names = new Map(Object.entries(reference.objectIds).map(([name, id]) => [id, name]));
  assert.equal(source.runs.length, report.runs.length);
  for (const [i, run] of report.runs.entries()) {
    const { side, version, limit, rows } = run;
    const stable = rows.map(({ file, bundleSha256, ...row }) => row);
    assert.deepEqual(source.runs[i], { side, version, limit, rows: stable });
    if (!output) continue;
    for (const [j, row] of rows.entries()) {
      const file = side + '-' + limit + '-' + (j + 1) + '.json';
      const bytes = readFileSync(join(replaying ? reviewed : output, file));
      assert.equal('sha256-' + sha(bytes), row.bundleSha256);
      const { returned } = JSON.parse(bytes).receipt;
      const order = returned.map(({ objectId, start, end }) => {
        const name = names.get(objectId);
        assert.equal(start, 0);
        assert.equal(page.chapters[name].size, end);
        return name;
      });
      assert.deepEqual(page.order[side][limit][j], order);
    }
  }
}

function replay() {
  assert.ok(pilot && !pilot.startsWith('-'));
  if (replaying) {
    assert.ok(process.argv.length === 6 && reviewed && !reviewed.startsWith('-'));
    assert.match(digest, /^[a-f0-9]{64}$/i);
  } else {
    assert.ok(process.argv.length <= 4 && (output === undefined || (output && !output.startsWith('-'))));
  }
  const pin = JSON.parse(verified('evidence/pin.json'));
  const questions = JSON.parse(verified('search/queries.json'));
  const reference = JSON.parse(verified('search/results.json'));
  const plan = {
    version: 1,
    imageId: 'files',
    principal: 'box:reader',
    sha256: pin.sha256,
    stateRoot: pin.stateRoot,
    policySha256: hashes['evidence/policy.json'],
    maxExcerptBytes: 1600,
    limits: [1, 2, 3, 4, 5, 6, 7, 8],
    before: 3,
    after: 3,
    cases: questions.map(({ id, query, expected }) => ({
      id,
      query,
      need: expected === null ? 'empty' : [{ objectId: reference.objectIds[expected] }],
    })),
  };
  const bytes = JSON.stringify(plan, null, 2) + '\n';
  assert.equal(sha(bytes), '7868cd69c3117fd21a9bda73214207558633a9e60625eef9297e81b41080f90d');
  const temp = mkdtempSync(join(tmpdir(), 'sheet-study-'));
  try {
    const args = [fileURLToPath(new URL('./read-window.mjs', import.meta.url))];
    for (const [name, data] of [
      ['image.v5', verified('evidence/files.v5')],
      ['policy.json', verified('evidence/policy.json')],
      ['plan.json', bytes],
    ]) {
      const p = join(temp, name);
      writeFileSync(p, data, { flag: 'wx', mode: 0o600 });
      args.push(p);
    }
    if (replaying) args.push('--recheck', reviewed, digest);
    else if (output) args.push('--keep', output);
    const child = spawnSync(process.execPath, args, {
      encoding: 'utf8',
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
    });
    // This fixture MUST stop the 3-to-3 upgrade. Exit 1 belongs to the gate.
    assert.equal(child.status, 1);
    const report = JSON.parse(child.stdout);
    assert.equal(report.accepted, false);
    assert.equal(report.planSha256, sha(bytes));
    compare(report, reference);
    compareViewer(report, questions, reference);
    console.log('Reproduced all 50 original result roots and checked 800 new search receipts.');
    console.log('3 to 3 held at 42/50. Q35 lost its section. Q30 gained its section.');
    console.log('The first tested limit that retains the old 3-hit successes is 4.');
    if (output) {
      console.log('All 2,247 excerpt positions and sizes match the offline viewer.');
      process.stderr.write(child.stderr);
    }
    if (output && !replaying) console.log('Open report.json from the new directory in Reading-window.html.');
  } finally {
    rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}

try {
  replay();
} catch {
  console.error(
    'Reproduction failed. Check the two installs, the unchanged pilot at ' +
      revision +
      ' and the requested directory or report digest.'
  );
  console.error('Usage: node replay-changeproof.mjs PATH_TO_PILOT [NEW_DIR | --recheck DIR REPORT_SHA256]');
  process.exitCode = 2;
}
