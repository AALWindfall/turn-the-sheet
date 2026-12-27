// SPDX-License-Identifier: Apache-2.0
// Compare the same local task set at actual, independently executed search limits.
import assert from 'node:assert/strict';
import { eligible } from './passage-plan.mjs';
import { bounded, finish, json, prepare, record, shape } from './window-logic.mjs';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const sha = (data) => createHash('sha256').update(data).digest('hex');
const MiB = 1024 * 1024;

function file(path, max) {
  const st = lstatSync(path);
  assert.ok(st.isFile() && bounded(st.size, max));
  const bytes = readFileSync(path);
  assert.equal(bytes.length, st.size);
  return bytes;
}

export { file, json, prepare, shape };
export { assess, cross } from './window-logic.mjs';

function save(folder, name, data) {
  writeFileSync(join(folder, name), data, { flag: 'wx', mode: 0o600 });
}

export async function readWindow(args, hint) {
  assert.ok(args.length >= 3);
  const [imagePath, policyFile, planFile, ...flags] = args;
  let keep,
    replay,
    expected,
    review,
    strict = false;
  while (flags.length) {
    const flag = flags.shift();
    if (flag === '--require-all' && !strict) strict = true;
    else if (flag === '--keep' && !keep && !replay && flags[0] && !flags[0].startsWith('-'))
      keep = flags.shift();
    else if (flag === '--recheck' && !keep && !replay && flags[0] && !flags[0].startsWith('-')) {
      replay = flags.shift();
      expected = flags.shift();
      assert.match(expected, /^[a-f0-9]{64}$/i);
      expected = expected.toLowerCase();
    } else if (flag === '--review' && !review) {
      const [number, host, output] = flags.splice(0, 3);
      assert.match(number, /^[1-9][0-9]{0,2}$/);
      assert.ok(['mcp', 'ai-sdk', 'mastra', 'openai-agents'].includes(host));
      assert.ok(output && !output.startsWith('-'));
      review = { index: Number(number) - 1, host, output };
    } else throw new Error('Invalid options');
  }
  if (review) {
    hint('--review requires a complete --recheck of the saved run.');
    assert.ok(replay);
  }
  hint('Install the locked dependencies at the project root and in study.');
  const core = await import('@knolo/core');
  const { Before, After, search, withReviewed } = await import('./live-readers.mjs');
  hint('Check the plan file. Use UTF-8 JSON up to 1 MiB.');
  const raw = file(planFile, MiB),
    plan = json(raw);
  hint('Check the image file and its SHA-256 against the approved plan.');
  const image = file(imagePath, 32 * MiB);
  assert.equal(plan.sha256, sha(image));
  hint('Check the policy file and its SHA-256 against the approved plan.');
  const policy = file(policyFile, MiB);
  assert.equal(plan.policySha256, sha(policy));
  hint('The policy starts with a UTF-8 BOM. Review a BOM-free copy and pin its new digest before rerunning.');
  assert.ok(!policy.subarray(0, 3).equals(Buffer.from([239, 187, 191])));
  hint('The image must be valid and match the approved stateRoot.');
  const contents = core.mountKnowledgeImageV5(image);
  assert.equal(plan.stateRoot, contents.stateRoot);
  hint('Check the committed policy, principal, and both query and read access to chunks.');
  const authorized = eligible(core, contents, policy, plan.principal, false);
  const objects = new Map(Array.from(authorized, ([id, data]) => [id, Buffer.from(data.buffer, data.byteOffset, data.byteLength)]));
  hint('Check the plan version, image ID, principal, hit limits and cases. See WINDOW.md.');
  prepare(plan, objects, hint);
  hint('Check that the policy is valid UTF-8 JSON.');
  const { limits, cases, imageId, principal, maxExcerptBytes } = plan;
  const note = {
    pack: { byteSha256: plan.sha256, stateRoot: plan.stateRoot },
    principal,
    policy: json(policy),
    receipt: { imageId },
  };
  if (keep) {
    hint('Use a new directory for --keep. Do not reuse a previous run.');
    assert.equal(lstatSync(keep, { throwIfNoEntry: false }), undefined);
  }
  let reviewed;
  if (replay) {
    // Only a digest received separately identifies the originally reviewed folder.
    hint('Check the saved directory and its report file.');
    assert.ok(lstatSync(replay).isDirectory());
    const saved = file(join(replay, 'report.json'), 64 * MiB);
    hint('The saved report does not match the independent digest. Stop and compare with the reviewed copy.');
    assert.equal(sha(saved), expected);
    hint('Check the saved report and use the exact original plan file for --recheck.');
    reviewed = json(saved);
    assert.equal(reviewed.planSha256, sha(raw));
    hint('Repeat the same --require-all setting as the original run.');
    assert.equal(reviewed.strict, strict);
  }
  if (review) {
    hint('Pick a numbered text case in this plan. A no-hit control cannot be a host review.');
    assert.ok(review.index < cases.length && cases[review.index].need !== 'empty');
  }
  hint('A writable temporary directory is required.');
  const temp = mkdtempSync(join(tmpdir(), 'sheet-upgrade-'));
  const path = join(temp, 'pinned.v5'),
    policyPath = join(temp, 'policy.json');
  function original({ objectId, start, end }) {
    const bytes = objects.get(objectId);
    assert.ok(start === 0 && bounded(end, bytes.length));
    return bytes.subarray(start, end);
  }
  try {
    save(temp, 'pinned.v5', image);
    save(temp, 'policy.json', policy);
    const runs = [];
    for (const [side, version, Service] of [
      ['before', '0.2.2', Before],
      ['after', '0.2.5', After],
    ]) {
      for (const limit of limits) {
        const rows = [];
        for (const [i, task] of cases.entries()) {
          const label = 'Case ' + (i + 1) + ', Tools ' + version + ', limit ' + limit + '. ';
          hint(label + 'Check access to the temporary directory.');
          const dir = mkdtempSync(join(temp, 'run-'));
          try {
            // search replays the redacted export, checks the citation's exact
            // file hash, and compares every returned excerpt to the image.
            let live;
            hint(label + 'The search or receipt check failed. Check the policy, principal, query and image.');
            try {
              live = await search(dir, { path, policyPath, note, original }, Service, maxExcerptBytes, limit, task.query);
            } catch (error) {
              if (error?.code === 'EXCERPT_BOM') {
                hint(label + 'The reader dropped the leading UTF-8 BOM. The delivered bytes differ from the receipt. Keep the original and check the reader version.');
              } else if (maxExcerptBytes < 4 && error?.code === 'IMAGE_INVALID') {
                hint(label + 'Check UTF-8 and maxExcerptBytes. If the first character does not fit, test a separate plan with at least 4 bytes.');
              }
              throw error;
            }
            // A silent control must exercise a real search. A tokenizer that
            // removes every term cannot establish absence of the target.
            if (task.need === 'empty' && live.result.hits.length === 0) {
              hint(label + 'No searchable terms in this control. Review the query or quote a short literal, then approve a new plan.');
              assert.ok(live.now.queryResult.plan.textQuery?.terms?.length);
            }
            hint(label + 'Check returned objects, receipt IDs and byte ranges.');
            const row = record(task, live, imageId, sha);
            if (keep || replay) row.file = side + '-' + limit + '-' + (i + 1) + '.json';
            if (keep) save(temp, row.file, live.current);
            if (replay) {
              // Never follow paths from a report. Read only numbered local files.
              hint(label + 'Check the saved receipt name and exact bytes against the reviewed report.');
              const prior = reviewed.runs[runs.length].rows[i];
              assert.equal(prior.file, row.file);
              const input = file(join(replay, row.file), 16 * MiB);
              assert.equal(prior.bundleSha256, 'sha256-' + sha(input));
              hint(label + 'The saved receipt or result does not match the fresh search.');
              await withReviewed(image, input, (_dir, checked) => {
                const past = checked.note;
                for (const key of ['pack', 'policy', 'principal']) assert.deepEqual(past[key], note[key]);
                assert.deepEqual(past.redacted, { caller: true });
                assert.equal(Object.hasOwn(past.receipt, 'caller'), false);
                for (const key of ['imageId', 'query', 'match', 'hitCount', 'queryResult', 'returned']) {
                  assert.deepEqual(past.receipt[key], live.now[key]);
                }
              });
              // Receipt IDs and timestamps change on each run. Keep the cited file hash.
              row.bundleSha256 = prior.bundleSha256;
              assert.deepEqual(row, prior);
            }
            rows.push(row);
          } finally {
            rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
          }
        }
        runs.push({ side, version, limit, rows });
      }
    }
    hint('Check the complete run and saved comparisons. Split large plans into smaller groups of questions.');
    const report = finish(plan, sha(raw), strict, runs);
    if (replay) assert.deepEqual(report, reviewed);
    let output = JSON.stringify(report, null, 2) + '\n';
    if (Buffer.byteLength(output) > 16 * MiB) output = JSON.stringify(report) + '\n';
    if (keep) {
      assert.ok(Buffer.byteLength(output) <= 64 * MiB);
      // Do not publish a partial run if a later query fails. A failed copy
      // may leave files on disk. Write the completion record last.
      hint('Check space and parent directory access. Discard any partial copy and choose a new directory.');
      mkdirSync(keep, { mode: 0o700 });
      for (const { rows } of runs) {
        for (const row of rows) save(keep, row.file, readFileSync(join(temp, row.file)));
      }
      save(keep, 'report.json', output);
      console.error('report.json SHA-256 ' + sha(output));
    }
    if (replay) console.error('Rechecked all ' + report.searches + ' saved receipts against fresh searches.');
    // A single optional review starts from the approved old receipt. It
    // requests the chosen new limit. It cannot grant a larger probe budget.
    if (review) {
      const { index, host } = review;
      const row = runs.find((r) => r.side === 'before' && r.limit === plan.before).rows[index];
      hint('The selected case needs a passing text search in the old reader.');
      assert.ok(row.ok && !row.empty);
      const handoff = {
        host, mount: imageId, bundleSha256: row.bundleSha256,
        limit: plan.after, need: cases[index].need,
      };
      hint('Choose a new writable review file. Existing files are never replaced.');
      writeFileSync(review.output, JSON.stringify(handoff, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      console.error('Review prepared for ' + row.file + '. The recorded upgrade decision is unchanged.');
    }
    return { plan, report, output };
  } finally {
    rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  // Use only fixed messages and loop positions. Never echo a query, case
  // ID, exception text, file path or digest supplied by the caller.
  let message = 'Check the command options and the 64-digit report digest for --recheck.';
  try {
    const { report, output } = await readWindow(process.argv.slice(2), (text) => { message = text; });
    process.stdout.write(output);
    process.exitCode = report.accepted ? 0 : 1;
  } catch {
    // An error from an adapter or a parser can contain private text or paths.
    console.error('Stopped. ' + message);
    console.error(
      'Usage: node read-window.mjs IMAGE POLICY PLAN [--require-all] [--keep NEW_DIR | --recheck DIR REPORT_SHA256 [--review CASE HOST NEW_FILE]]'
    );
    process.exitCode = 2;
  }
}
