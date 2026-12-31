// SPDX-License-Identifier: Apache-2.0
// Optional live CLI comparison. Only supply a trusted local build of #4814.
// No package, trace or source provided by the user is opened by this test.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { experiment } from './cases.mjs';
import { records, python } from './data.mjs';
import { originals } from './originals.mjs';

const [checkout, ...rest] = process.argv.slice(2);
assert.ok(!rest.length && (!checkout || !checkout.startsWith('-')),
  'Use node quote/originals.integration.mjs [TRUSTED_KNOLO_CORE_WITH_4814]');
const released = join(import.meta.dirname, '../node_modules/@knolo/cli/bin/knolo.mjs');
const proposal = checkout && resolve(checkout, 'packages/cli/bin/knolo.mjs');
const question = 'Which search did the host deliver?';
const files = dir => ['--source', dir + '/stdout.json', '--source', dir + '/support-policy.receipt.json'];
const digest = data => createHash('sha256').update(data).digest('hex');

function compare(host, source, cwd) {
  function cli(script, args, diagnostic) {
    const env = { HOME: cwd, TEMP: cwd, TMP: cwd, TMPDIR: cwd, USERPROFILE: cwd, APPDATA: cwd, LOCALAPPDATA: cwd };
    if (process.platform === 'win32') env.SystemRoot = process.env.SystemRoot;
    const p = spawnSync(process.execPath, [script, 'research', ...args, '--json'], {
      cwd, env, encoding: 'utf8', timeout: 30000, windowsHide: true,
    });
    assert.ifError(p.error);
    assert.equal(p.status, diagnostic ? 1 : 0, p.stderr);
    if (diagnostic) {
      assert.match(p.stderr, diagnostic);
      return;
    }
    assert.equal(p.stderr, '');
    const result = JSON.parse(p.stdout);
    assert.equal(result.ok, true);
    return result;
  }

  const { cases, inputs } = originals(experiment(source));
  mkdirSync(cwd);
  for (const [name, pair] of Object.entries(inputs)) {
    mkdirSync(join(cwd, name));
    const put = (file, data) => writeFileSync(join(cwd, name, file), data, { flag: 'wx', mode: 0o600 });
    put('stdout.json', pair.stdout);
    put('support-policy.receipt.json', pair.bundle);
    assert.deepEqual(pair.image, inputs.saved.image);
  }
  const keep = (name, out) => {
    const packed = cli(released, ['package', '--question', question, '--agent', 'reviewer', ...files(name), '--out', out]);
    assert.equal(packed.sources, 2);
    const verified = cli(released, ['verify', out]);
    assert.equal(verified.stateRoot, packed.stateRoot);
    assert.equal(verified.sha256, 'sha256-' + digest(readFileSync(join(cwd, out))));
    return verified.sha256;
  };
  const original = 'review.knolo';
  const pin = keep('saved', original);
  const verify = ['verify', original];
  console.log('%s | CLI 6.2.11 | saved two files | %s', host, pin);
  if (!proposal) return;
  const ordinary = cli(proposal, verify);
  assert.equal(ordinary.sha256, pin);
  assert.equal(ordinary.sourceFilesChecked, undefined);
  for (const [name, result] of Object.entries(cases)) {
    const same = result.reviewed.sameOutput && result.reviewed.sameReceipt;
    assert.equal(same, name === 'saved');
    const compared = cli(proposal, [...verify, ...files(name)],
      same ? null : /RESEARCH_SOURCE_MISMATCH: bytes differ for/);
    if (same) assert.deepEqual(compared, { ...ordinary, sourceFilesChecked: 2 });
    assert.equal('sha256-' + digest(readFileSync(join(cwd, original))), pin);
    console.log('%s | %s | quote %s | files %s', host, name, result.matched, same);
  }
  const later = 'later.knolo';
  assert.notEqual(keep('both', later), pin);
  assert.equal(cli(proposal, ['verify', later, ...files('both')]).sourceFilesChecked, 2);
  console.log('%s | #4814 | B matches its own new pack with a different pin', host);
}

const dir = mkdtempSync(join(tmpdir(), 'sheet-originals-'));
try {
  compare('JS', records, join(dir, 'js'));
  compare('Python', python, join(dir, 'python'));
  if (!proposal) console.log('Supply a trusted #4814 checkout to compare the saved files with the proposed CLI.');
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
