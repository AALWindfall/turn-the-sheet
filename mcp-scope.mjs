// SPDX-License-Identifier: Apache-2.0
// The worksheet CLI already speaks MCP over stdio. Here it starts the two
// published, locked installs. Input files can supply data, never a command.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pairQuestions } from './lab-copy.mjs';
import { pinPassages } from './pin-passages.mjs';
import { checkResponse } from './search-checked.mjs';
import { compareScopes, examples } from './scope-logic.mjs';
import { prepare } from './window-logic.mjs';
import { recheckScope } from './verify-scope.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');
const read = p => JSON.parse(readFileSync(p, 'utf8'));

export function stdio({ root, scratch, session }, version) {
  const base = version === '0.2.2' ? root : join(root, 'study');
  const modules = join(base, 'node_modules', '@knolo');
  assert.equal(read(join(modules, 'mcp/package.json')).version, '0.2.4');
  assert.equal(read(join(modules, 'tools/package.json')).version, version);
  const program = join(modules, 'mcp/bin/knolo-mcp.mjs');
  return async (sources, run) => {
    const dir = mkdtempSync(join(scratch, 'packs-'));
    const write = (name, bytes) => {
      const path = join(dir, name);
      writeFileSync(path, bytes, { flag: 'wx', mode: 0o600 });
      return path;
    };
    const policyPath = write('policy.json', sources[0].policy);
    const config = {
      agentId: 'reader', auditDir: join(dir, 'audit'),
      maxHits: 8, maxExcerptBytes: sources[0].plan.maxExcerptBytes,
      mounts: sources.map(({ image, plan }, i) => ({
        id: plan.imageId, agents: ['reader'], principal: plan.principal,
        path: write(i + '.v5', image), policyPath, sha256: plan.sha256, stateRoot: plan.stateRoot,
      })),
    };
    const mounted = sources.map((source, i) => ({ ...source, path: config.mounts[i].path }));
    const path = write('config.json', JSON.stringify(config));
    return session(path, call => run(async (limit, query, imageIds) => {
      const request = { query, limit, ...(imageIds && { imageIds }) };
      const result = await call('knolo_search', request);
      return checkResponse(dir, mounted, request, result);
    }), program);
  };
}

export async function scopeCommand(args, local) {
  if (args.length) {
    // Validate the approved original run before starting the MCP subprocess.
    assert.equal(args.length, 2);
    await recheckScope(args, stdio(local, '0.2.5'));
    console.log('MCP 0.2.4 over stdio matched the recorded scopes.');
    return;
  }
  const bytes = name => readFileSync(join(local.root, name));
  const input = {
    image: bytes('files.v5'), other: bytes('windows.v5'), policy: bytes('policy.json'),
  };
  const instructions = pairQuestions(JSON.parse(bytes('questions.json')));
  const plan = pinPassages(input.image, input.policy, instructions);
  const sources = examples({ ...input, plan }, sha);
  prepare(plan, sources[1].objects);
  const summary = [];
  let receipts = 0;
  for (const version of ['0.2.2', '0.2.5']) {
    // A demonstration has no external approval. Discard the temporary files
    // after the comparisons and report only the measured positions and counts.
    const scope = await stdio(local, version)(sources, run =>
      compareScopes(plan, null, sha, run, (_name, { current }) => {
        receipts++;
        return 'sha256-' + sha(current);
      }, version));
    for (const result of scope.checks) {
      const [rule, blank, control] = result.rows;
      const label = result.mode === 'visible' ? 'both packs' : 'worksheet only';
      const where = (r) => r.ranks[0] ? '#' + r.ranks[0] : 'absent';
      const count = control.sources.reduce((n, item) => n + item.hits, 0);
      summary.push('Tools ' + scope.reader + ' | ' + label.padEnd(14) + ' | rule ' + where(rule) +
        ' | blank ' + where(blank) + ' | Git hits ' + count + ' | ' + result.passed + '/' + result.rows.length);
    }
  }
  console.log('Knolo MCP 0.2.4 over stdio | ' + plan.after + ' hits per pack | rule required by #' +
    plan.cases[0].need[0].byRank + ' | expected Git hits 0');
  console.log(summary.join('\n'));
  console.log(receipts + ' receipts exported, verified and cited. Both packs stayed mounted.');
}
