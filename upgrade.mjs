// SPDX-License-Identifier: Apache-2.0
// Check the proposed reader with one pack and a batch of reviewed query exports.
// An optional read probe can diagnose a gap. It can never change the exit code.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { checkCoverage } from './coverage.mjs';
import { deliverReviewed } from './delivery.mjs';

const usage = 'node upgrade.mjs [--first] [--probe] [--cap BYTES] IMAGE REVIEWED...';
const MAX_FILES = 256;
const MiB = 1024 * 1024;

function file(path, max) {
  const stat = lstatSync(path);
  assert.ok(stat.isFile() && stat.size > 0 && stat.size <= max);
  const bytes = readFileSync(path);
  assert.equal(bytes.length, stat.size);
  return bytes;
}

function parse(args) {
  const flags = new Set();
  let cap = 1600;
  while (args[0]?.startsWith('--')) {
    const key = args.shift();
    assert.ok(['--first', '--probe', '--cap'].includes(key) && !flags.has(key));
    flags.add(key);
    if (key === '--cap') {
      const value = args.shift();
      assert.match(value, /^[1-9]\d{0,4}$/);
      cap = Number(value);
      assert.ok(cap <= 65536);
    }
  }
  const image = file(args.shift(), 32 * MiB);
  const paths = [];
  for (const operand of args) {
    if (lstatSync(operand).isDirectory()) {
      const names = readdirSync(operand).filter((n) => /\.json$/i.test(n)).sort();
      assert.ok(names.length && names.length <= MAX_FILES);
      paths.push(...names.map((n) => join(operand, n)));
    } else paths.push(operand);
    assert.ok(paths.length <= MAX_FILES);
  }
  assert.ok(paths.length);
  return { image, paths, cap, first: flags.has('--first'), probe: flags.has('--probe') };
}

function assess(note, live, span) {
  const coverage = checkCoverage(note, JSON.parse(live.current), span);
  assert.notEqual(coverage.status, 'different-scope');
  const { at, status, firstGap } = coverage;
  const usable = coverage.covered && (!span || at[0] === 1);
  const reason = usable ? null : coverage.covered ? 'moved' : firstGap?.reason ?? status;
  return { usable, at, reason };
}

async function probe(src, live, span, caller) {
  let gets = 0;
  try {
    const { report } = await deliverReviewed({
      image: src.image, reviewed: src.reviewed, current: live.current, result: live.result, span,
      get: (args) => {
        gets++;
        return live.service.get(args, caller);
      },
    });
    return { status: gets ? 'recovered' : 'reordered', gets, bytes: report.fetchedBytes };
  } catch {
    return { status: 'held', gets };
  }
}

async function one(readers, options, input, number) {
  const { Before, After, caller, search, withReviewed } = readers;
  return withReviewed(options.image, input, async (dir, src) => {
    const { returned, queryResult } = src.note.receipt;
    const span = options.first && returned.length
      ? { entry: 1, start: returned[0].start, end: returned[0].end }
      : undefined;
    const run = (version) => search(mkdtempSync(join(dir, 'reader-')), src, version, options.cap, queryResult.plan.limit);
    const before = assess(src.note, await run(Before), span);
    const live = await run(After);
    const after = assess(src.note, live, span);
    const outcome = !returned.length ? 'empty-reference'
      : before.usable ? (after.usable ? 'kept' : 'lost')
      : (after.usable ? 'gained' : 'gap-on-both');
    const reviewedSha256 = createHash('sha256').update(input).digest('hex');
    const row = { input: number, reviewedSha256, outcome, before, after };
    if (options.probe && !after.usable && returned.length)
      row.probe = await probe(src, live, span, caller);
    return row;
  });
}

let index = 0;
try {
  const options = parse(process.argv.slice(2));
  const readers = await import('./live-readers.mjs');
  const rows = [];
  for (const path of options.paths) {
    index++;
    rows.push(await one(readers, options, file(path, MiB), index));
  }
  const failed = rows.filter((r) => !r.after.usable).length;
  const result = {
    before: '0.2.2', after: '0.2.5', excerptBytes: options.cap,
    require: options.first ? 'first-at-first' : 'all-ranges', checked: rows.length, failed, rows,
  };
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = failed ? 1 : 0;
} catch {
  const where = index ? ' at input ' + index : '';
  console.error('Upgrade check stopped' + where + '. Check both installs and trusted inputs. Use ' + usage);
  process.exitCode = 2;
}
