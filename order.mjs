// SPDX-License-Identifier: Apache-2.0
// Use the same MCP client and verified exports as the worksheet. Check the
// combined response before considering what each source returned separately.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as core from '@knolo/core';
import { approved } from './receive.mjs';
import { file } from './read-window.mjs';
import { eligible } from './passage-plan.mjs';
import { assess, prepare, record } from './window-logic.mjs';
import { stdio } from './mcp-scope.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');
const encode = data => JSON.stringify(data, null, 2) + '\n';
const hash = /^[a-f0-9]{64}$/i;
const MiB = 1024 * 1024;
const id = /^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,79}$/;

// The two images must permit the same principal under the already approved
// policy. Do not infer access from a convenient policy supplied by the other pack.
function source(input, name, bytes, expected) {
  assert.match(name, id);
  assert.equal(sha(bytes), expected);
  const loaded = core.mountKnowledgeImageV5(bytes);
  const { policy, plan: { principal, maxExcerptBytes } } = input;
  const objects = eligible(core, loaded, policy, principal);
  const plan = { imageId: name, stateRoot: loaded.stateRoot, sha256: expected, principal, maxExcerptBytes };
  return { plan, policy, image: bytes, objects };
}

function demo(root) {
  const pinned = (path, digest) => {
    const bytes = file(join(root, path), MiB);
    assert.equal(sha(bytes), digest);
    return bytes;
  };
  // ChangeProof by jajazpua. Unmodified data, Apache-2.0. See ORDER.md.
  const data = JSON.parse(pinned('changeproof-results.json',
    'b4445268b62585f5f11e72103d3a875bf60cc55e444effec053904ca9f80f261'));
  const image = pinned('changeproof.v5', 'a0e2d7bc65657a59d650022cc9c7b999826d7bd8a089171e6f0696428b1882df');
  const policy = pinned('policy.json', '5193117425ca38a311831e83f98671c260bea6b1746d52b5fc6aa2d8b658ffd9');
  const windows = '1be1d3583d0fc9fbb7d34923d611a2a752edf2600672b55b3746b991a5edf501';
  const other = pinned('windows.v5', windows);
  assert.equal(data.rows.length, 50);
  assert.equal(data.rows.filter(x => x.expected === null).length, 10);
  const previous = pinned('Reading-window.html',
    '672802e5dd7a32fee73ffb352a40f3ebbf24c0a40dc5c09b9a6e083072d8a1d5').toString('utf8');
  const prior = JSON.parse(/<script type="application\/json" id="samples">(.*?)<\/script>/s.exec(previous)[1]);
  assert.deepEqual(data.rows.map(({ id, query, expected }) => ({ id, query, expected })), prior.labels.fifty);
  const plan = {
    version: 1, imageId: 'files', principal: 'box:reader', sha256: sha(image),
    stateRoot: 'sha256-091b0fc90b125a2cf0ea2329065d70fa08d5fa6025e0758a5abddb3adddca900',
    policySha256: sha(policy), before: 8, after: 8, limits: [8], maxExcerptBytes: 1600,
    cases: data.rows.map(({ id, query, expected }) => ({
      id, query, need: expected === null ? 'empty' : [{ objectId: data.objectIds[expected], byRank: 1 }],
    })),
  };
  const run = prior.fifty.runs.find(r => r.side === 'after' && r.limit === 8);
  return { image, policy, plan, other, name: 'skills', otherHash: windows,
    reference: data, chapters: prior.chapters, approvedRows: run.rows };
}

async function custom(args, hint) {
  const [path, digest, otherFile, otherHash, name] = args;
  hint('Use order CHECK RUN_SHA256 OTHER.v5 OTHER_SHA256 OTHER_ID. Supply both digests independently.');
  assert.equal(args.length, 5);
  assert.match(digest, hash);
  assert.match(otherHash, hash);
  assert.match(name, id);
  const dir = resolve(path);
  hint('Use the browser lab limits: up to six cases, three limits, eight hits and 8192 bytes per hit.');
  const submitted = JSON.parse(file(join(dir, 'plan.json'), MiB));
  assert.ok(Array.isArray(submitted.cases) && submitted.cases.length <= 6 &&
    Array.isArray(submitted.limits) && submitted.limits.length <= 3 &&
    submitted.limits.every(n => n <= 8) && submitted.maxExcerptBytes <= 8192);
  const { report, plan } = await approved({ dir, digest: digest.toLowerCase() }, hint);
  if (!report.accepted || report.selected.newPass !== plan.cases.length) return null;
  hint('Use an approved lab plan of up to six questions. Choose another ID and a different, pinned companion.');
  assert.ok(plan.cases.length <= 6 && plan.after <= 8 && plan.maxExcerptBytes <= 8192);
  assert.notEqual(name, plan.imageId);
  const image = file(join(dir, 'image.v5'), 32 * MiB);
  const policy = file(join(dir, 'policy.json'), MiB);
  assert.equal(sha(policy), plan.policySha256);
  const other = file(resolve(otherFile), 32 * MiB);
  assert.equal(sha(other), otherHash.toLowerCase());
  assert.notEqual(sha(other), plan.sha256);
  const run = report.runs.find(r => r.side === 'after' && r.limit === plan.after);
  return { image, policy, plan, other, otherHash: sha(other), name, approvedRows: run.rows,
    approvedSha256: digest.toLowerCase(), planSha256: report.planSha256 };
}

export function measurement(task, hitList, target) {
  const own = hitList.filter(h => h.imageId === target);
  // A byte-identical hit in another image cannot fill a requirement.
  const returned = hitList.map(h => h.imageId === target ? h : { objectId: null });
  const decision = assess(task.need, returned);
  return { ...decision, sourceRanks: assess(task.need, own).ranks };
}

function fingerprint(descriptor) {
  const { resultRoot, planRoot, match, hits, bytes, returned } = descriptor;
  return { resultRoot, planRoot, match, hits, bytes, returned };
}

function verifySingle(row, wanted) {
  assert.equal(row.id, wanted.id);
  const s = row.sources[0];
  for (const k of ['resultRoot', 'planRoot', 'match', 'hits', 'bytes']) assert.equal(s[k], wanted[k]);
  assert.deepEqual(row.ranks, wanted.ranks);
}

function sink(output) {
  if (output) {
    assert.equal(lstatSync(output, { throwIfNoEntry: false }), undefined);
    mkdirSync(output, { mode: 0o700 });
  }
  return (name, bytes) => {
    if (output) writeFileSync(join(output, name), bytes, { flag: 'wx', mode: 0o600 });
    return sha(bytes);
  };
}

// Each call gets a new verified, caller-redacted receipt per requested source.
// The call with an implicit scope is checked against the explicit same-order
// request, so the comparisons below change just the two IDs' order.
async function one(run, state, version, mode, requested, index) {
  const { input: { plan, name }, save, seen } = state;
  const task = plan.cases[index];
  const order = requested ?? [name, plan.imageId];
  const { hits, verified } = await run(plan.after, task.query, requested);
  state.calls++;
  assert.equal(verified.length, order.length);
  const sources = verified.map((item, j) => {
    const imageId = order[j];
    assert.ok(!seen.has(item.now.receiptId));
    seen.add(item.now.receiptId);
    const checked = record(task, item, imageId, sha);
    const file = mode + '-' + (index + 1) + '-' + (j + 1) + '.json';
    const digest = save(file, item.current);
    assert.equal(checked.bundleSha256, 'sha256-' + digest);
    const returned = item.now.returned.map(({ objectId, start, end }) => ({ objectId, start, end }));
    const { match, resultRoot, planRoot, bytes } = checked;
    return { imageId, hits: checked.hits, bytes, match, resultRoot, planRoot, returned,
      receiptId: item.now.receiptId, file, bundleSha256: checked.bundleSha256 };
  });
  // Verify the actual order, even if the same object exists in both images.
  assert.deepEqual(hits.map(({ imageId, objectId, start, end }) => ({ imageId, objectId, start, end })),
    sources.flatMap(s => s.returned.map(entry => ({ imageId: s.imageId, ...entry }))));
  return { id: task.id, version, control: task.need === 'empty',
    ...measurement(task, hits, plan.imageId), sources };
}

function compare({ alone, visible, otherFirst, targetFirst }, wanted) {
  verifySingle(alone, wanted);
  const source = (r, i) => fingerprint(r.sources[i]);
  for (const trial of [visible, otherFirst]) {
    assert.deepEqual(source(trial, 1), source(alone, 0));
    assert.deepEqual(source(trial, 0), source(targetFirst, 1));
  }
  assert.deepEqual(source(targetFirst, 0), source(alone, 0));
  assert.deepEqual(visible.ranks, otherFirst.ranks);
  assert.equal(visible.ok, otherFirst.ok);
  assert.deepEqual(targetFirst.ranks, alone.ranks);
  if (!alone.control) assert.equal(targetFirst.ok, alone.ok);
  else assert.equal(targetFirst.ok, otherFirst.ok);
}

const count = (rows, mode) => rows.filter(row => row[mode].ok).length;

export function pageData(input, results) {
  const { reference, chapters, plan } = input;
  const key = new Map(Object.entries(reference.objectIds).map(([k, v]) => [v, k]));
  const sections = source => source.returned.map(({ objectId, start, end }) => {
    const k = key.get(objectId);
    assert.ok(k && chapters[k]);
    assert.equal(start, 0);
    assert.equal(end, chapters[k].size);
    return k;
  });
  assert.equal(results.length, 50);
  const rows = results.map(({ original, alone, otherFirst, targetFirst }, i) => {
    const { id, query, expected, raw } = reference.rows[i];
    const prior = original.sources[0];
    assert.equal(original.id, id);
    assert.equal(prior.resultRoot, raw.resultRoot);
    assert.equal(prior.match, raw.match);
    assert.deepEqual(sections(prior), raw.hits);
    assert.equal(original.ok, raw.correct);
    const returned = sections(alone.sources[0]);
    const target = expected === null ? 0 : returned.indexOf(expected) + 1;
    const windowsHits = otherFirst.sources[0].hits;
    const ranks = { alone: alone.ranks[0] ?? null, windowsFirst: otherFirst.ranks[0] ?? null,
      playbookFirst: targetFirst.ranks[0] ?? null };
    assert.equal(ranks.alone, target || null);
    assert.equal(ranks.windowsFirst, target ? target + windowsHits : null);
    assert.equal(ranks.playbookFirst, ranks.alone);
    return { id, query, expected, windowsHits, sections: returned, ranks };
  });
  return { version: 1, tools: '0.2.5', mcp: '0.2.4', limit: plan.after,
    maxExcerptBytes: plan.maxExcerptBytes, chapters, rows };
}

export function summarize(results) {
  const keys = ['alone', 'visible', 'otherFirst', 'targetFirst'];
  const totals = Object.fromEntries(keys.map(key => [key, count(results, key)]));
  const lost = results.filter(r => r.alone.ok && !r.visible.ok);
  const newHits = lost.filter(r => r.alone.control).length;
  const late = lost.filter(r => !r.alone.control).length;
  const baseMisses = results.length - totals.alone;
  return { totals, late, newHits, baseMisses };
}

const print = (rows, summary, custom) => {
  const { totals, late, newHits, baseMisses } = summary;
  console.log('MCP 0.2.4 | Tools 0.2.5 | same mounts, same questions and per-pack limits');
  const amount = n => n + '/' + rows.length;
  console.log('Target alone ' + amount(totals.alone) + ' | both, other first ' +
    amount(totals.otherFirst) + ' | both, target first ' + amount(totals.targetFirst));
  console.log('Already missed ' + baseMisses + ' | pushed back ' + late + ' | new hits on empty controls ' + newHits);
  if (!custom) {
    const row = rows[21];
    console.log('Q22 | ' + row.otherFirst.sources[0].hits + ' Windows hits + ' +
      row.otherFirst.sources[1].hits + ' playbook hits. Target #' + row.otherFirst.ranks[0] +
      ' becomes #' + row.targetFirst.ranks[0] + ' with both packs still requested.');
    console.log('Reproduced all 50 published Tools 0.2.2 result roots.');
  } else {
    for (const [i, row] of rows.entries()) {
      const verdict = r => r.ok ? 'pass' : r.control ? 'unexpected hit' :
        r.issues.map(x => 'passage ' + x.item + ' ' + x.reason +
        (r.ranks[x.item - 1] ? ' #' + r.ranks[x.item - 1] : '')).join(', ');
      console.log('Case ' + (i + 1) + ' | other first: ' + verdict(row.otherFirst) +
        ' | target first: ' + verdict(row.targetFirst) + ' | target alone: ' + verdict(row.alone));
    }
    console.log((totals.visible === rows.length ? 'PASS ' : 'HOLD ') + amount(totals.visible) +
      ' for the default order. No settings were changed.');
  }
};

export async function orderCommand(args, local, hint, destination) {
  const output = destination ? resolve(destination) : null;
  hint('Use order alone or order CHECK RUN_SHA256 OTHER.v5 OTHER_SHA256 OTHER_ID. Optionally add --receipts NEW_DIR.');
  assert.ok(args.length === 0 || (args.length === 5 && args.every(s => s && !s.startsWith('-'))));
  const personal = args.length > 0;
  hint('Check the fixed ChangeProof and Windows examples against ORDER.md.');
  const input = personal ? await custom(args, hint) : demo(local.root);
  if (!input) {
    console.error('Held. The input plan did not pass. No order trials were made.');
    return 1;
  }
  hint('Check both image pins, IDs, the approved principal and the shared policy. Only use trusted files.');
  const { plan, name, otherHash } = input;
  const target = plan.imageId;
  const sources = [
    source(input, name, input.other, otherHash),
    source(input, target, input.image, plan.sha256),
  ];
  assert.equal(sources[1].plan.stateRoot, plan.stateRoot);
  prepare(plan, sources[1].objects);
  hint('Choose an unused private output directory. Saved receipts include questions and policy.');
  const state = { input, save: sink(output), seen: new Set(), calls: 0 };
  const rows = plan.cases.map(() => ({}));
  const trials = [
    ['alone', [target]],
    ['visible', undefined],
    ['otherFirst', [name, target]],
    ['targetFirst', [target, name]],
  ];
  async function batch(version, modes) {
    hint('Check both locked installs, MCP responses and local storage. Discard any incomplete output.');
    await stdio(local, version)(sources, async run => {
      for (const [mode, requested] of modes) {
        if (!personal) console.error('Tools ' + version + ' · ' + mode + ' · 50 questions');
        for (let i = 0; i < rows.length; i++) {
          rows[i][mode] = await one(run, state, version, mode, requested, i);
        }
      }
    });
  }
  if (!personal) await batch('0.2.2', [['original', [target]]]);
  await batch('0.2.5', trials);
  hint('The approved single-source result, hits or source order did not reproduce. Discard incomplete output.');
  rows.forEach((r, i) => compare(r, input.approvedRows[i]));
  const summary = summarize(rows);
  let studySha256;
  if (!personal) {
    const study = pageData(input, rows);
    assert.deepEqual(summary, {
      totals: { alone: 39, visible: 10, otherFirst: 10, targetFirst: 39 },
      late: 29, newHits: 0, baseMisses: 11,
    });
    assert.equal(count(rows, 'original'), 38);
    assert.equal(state.calls, 250);
    assert.equal(state.seen.size, 400);
    hint('The new search measurements differ from mount-study.json. Check the inputs and reader versions.');
    const bytes = encode(study);
    assert.equal(sha(bytes), sha(file(join(local.root, 'mount-study.json'), MiB)));
    studySha256 = state.save('mount-study.json', bytes);
  }
  const report = {
    version: 1, mcp: '0.2.4', tools: '0.2.5', approvedSha256: input.approvedSha256,
    planSha256: input.planSha256 ?? sha(encode(plan)), studySha256, policySha256: plan.policySha256,
    sources: sources.map(s => s.plan), limit: plan.after, requests: state.calls,
    receipts: state.seen.size, summary, rows,
  };
  if (output) {
    hint('Could not save the complete report. Discard any partial output.');
    const receipt = state.save('report.json', encode(report));
    console.error('Keep the directory private. Report SHA-256 ' + receipt);
  }
  print(rows, summary, personal);
  if (studySha256) console.log('Study SHA-256 ' + studySha256);
  console.log(state.calls + ' searches, ' + state.seen.size + ' fresh receipts exported, verified and cited.');
  return personal && summary.totals.visible !== rows.length ? 1 : 0;
}
