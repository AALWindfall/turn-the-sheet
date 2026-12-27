// SPDX-License-Identifier: Apache-2.0
// Reproduce the two-pack experiment with ordinary Node I/O and the native
// receipt CLI. A digest trusted separately identifies the scope report.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { approved } from './receive.mjs';
import { file, json } from './read-window.mjs';
import { withReviewed } from './live-readers.mjs';
import { examples, compareScopes } from './scope-logic.mjs';
import { searchChecked } from './search-checked.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const MiB = 1024 * 1024;
let message = 'Use node verify-scope.mjs CHECK SCOPE_REPORT_SHA256';
async function direct(sources, run) {
  return run(async (limit, query, ids) => {
    const policy = sources[0].policy;
    const home = mkdtempSync(join(tmpdir(), 'sheet-scope-'));
    try {
      const write = (name, data) => {
        const path = join(home, name);
        writeFileSync(path, data, { flag: 'wx', mode: 0o600 });
        return path;
      };
      write('policy.json', policy);
      const mounted = sources.map((s, i) => ({ ...s, path: write(i + '.v5', s.image) }));
      return await searchChecked(home, mounted, '0.2.5', limit, query, ids);
    } finally {
      rmSync(home, { recursive: true, force: true, maxRetries: 3 });
    }
  });
}

export async function recheckScope(args, drive = direct) {
  const [folder, digest] = args;
  assert.equal(args.length, 2);
  assert.match(digest, /^[a-fA-F0-9]{64}$/);
  const dir = resolve(folder);
  message = 'Check the extracted files and separately approved scope digest.';
  assert.ok(lstatSync(dir).isDirectory() && lstatSync(join(dir, 'scope')).isDirectory());
  const bytes = file(join(dir, 'scope/report.json'), MiB);
  assert.equal(sha(bytes), digest.toLowerCase());
  const saved = json(bytes);
  const { approvedSha256 } = saved;
  assert.match(approvedSha256, /^[a-f0-9]{64}$/);
  const { plan, report } = await approved({ dir, digest: approvedSha256 }, text => { message = text; });
  message = 'The single-pack run must pass every question before the scope check.';
  assert.ok(report.accepted && report.selected.newPass === plan.cases.length && plan.cases.length <= 6);
  const policy = file(join(dir, 'policy.json'), MiB);
  const sources = examples({
    plan, policy, image: file(join(dir, 'image.v5'), 2 * MiB),
    other: file(fileURLToPath(new URL(plan.imageId === 'skills' ? 'files.v5' : 'windows.v5', import.meta.url)), 2 * MiB),
  }, sha);
  let calls = 0, checked = 0;
  const fresh = await drive(sources, search => compareScopes(plan, approvedSha256, sha, async (limit, query, ids, n) => {
    message = 'Case ' + n + '. Could not rerun the two mounted packs.';
    calls++;
    return search(limit, query, ids);
  }, async (name, live, imageId) => {
    const source = sources.find(s => s.plan.imageId === imageId);
    message = 'Check the saved receipt for ' + imageId + ' in the scope comparison.';
    // The name comes only from our fixed loop. Never follow paths in a report.
    const raw = file(join(dir, name), 4 * MiB);
    await withReviewed(source.image, raw, (_dir, { note }) => {
      const current = json(live.current);
      for (const key of ['pack', 'principal', 'redacted', 'policy']) assert.deepEqual(note[key], current[key]);
      for (const key of ['imageId', 'query', 'match', 'hitCount', 'queryResult', 'returned'])
        assert.deepEqual(note.receipt[key], live.now[key]);
    });
    checked++;
    return 'sha256-' + sha(raw);
  }));
  message = 'The scope report and fresh results differ.';
  assert.deepEqual(fresh, saved);
  assert.equal(calls, 2 * plan.cases.length);
  assert.equal(checked, 3 * plan.cases.length);
  console.error('Rechecked all ' + checked + ' scope receipts from ' + calls + ' additional searches.');
  for (const result of fresh.checks)
    console.log(result.mode + ' ' + result.passed + '/' + result.rows.length);
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    await recheckScope(process.argv.slice(2));
  } catch {
    console.error('Stopped. ' + message);
    process.exitCode = 2;
  }
}
