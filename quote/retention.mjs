// SPDX-License-Identifier: Apache-2.0
// Run only with trusted local builds. Each row uses one search and a fresh audit.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

async function trial(root, branch, method, maxAuditRecords, checkQuote) {
  const { KnoloOpenClawService: Service, citeReceiptBundle } =
    await import(pathToFileURL(resolve(root, 'packages/knolo-tools/dist/index.js')));
  assert.equal(typeof Service.prototype.searchWithCitations === 'function', branch === '#4208');
  const base = realpathSync(tmpdir());
  const dir = mkdtempSync(join(base, 'quote-audit-'));
  const json = name => JSON.parse(readFileSync(join(dir, name)));
  const run = (file, ...args) => execFileSync(process.execPath, [resolve(root, file), ...args],
    { cwd: dir, stdio: 'pipe', windowsHide: true, timeout: 30000 });
  try {
    run('examples/google_adk_python/prepare-fixture.mjs', dir);
    const config = { ...json('knolo-mcp.json'), maxAuditRecords };
    const win = resolve(root, 'examples/windows-node-ci-pack/verification');
    const { sha256, stateRoot } = JSON.parse(readFileSync(join(win, 'pins.json'))).scopes.skills;
    config.mounts.push({
      id: 'skills', agents: [config.agentId], principal: 'box:reader', sha256, stateRoot,
      path: join(win, 'skills.v5'), policyPath: join(win, 'policy.json'),
    });
    writeFileSync(join(dir, 'two.json'), JSON.stringify(config), { flag: 'wx', mode: 0o600 });
    const service = await Service.create(config);
    const args = [{ query: 'enterprise refunds', limit: 4 }, { agentId: config.agentId }];
    const capture = method === 'searchWithCitations';
    const { result, sources = [] } = capture
      ? await service.searchWithCitations(...args, 256 * 1024)
      : { result: await service.search(...args) };
    const { hits, receipts } = result;
    assert.equal(hits.length, 1);
    assert.equal(hits[0].imageId, 'support-policy');
    assert.equal(hits[0].excerpt, 'Annual enterprise refunds are available within 30 days.');
    assert.deepEqual(receipts.map(r => r.imageId), ['support-policy', 'skills']);
    assert.equal(receipts[1].match, 'none');
    assert.equal(hits[0].receiptId, receipts.find(r => r.imageId === hits[0].imageId).receiptId);
    if (maxAuditRecords === 1) await assert.rejects(service.verifyReceipt(hits[0].receiptId), { code: 'NOT_FOUND' });

    run('packages/cli/bin/knolo.mjs', 'receipt', 'export', '--all', '--redact', '--config', 'two.json', '--out', 'batch');
    const { entries, skippedCount } = json('batch/manifest.json');
    assert.equal(skippedCount, 0);
    const ids = rows => rows.map(r => r.receiptId).sort();
    assert.deepEqual(ids(entries), ids(receipts.slice(-maxAuditRecords)));
    assert.deepEqual(ids(sources), capture ? ids(receipts) : []);
    const stdout = Buffer.from(JSON.stringify(hits[0]));
    let verified = 0, quote = 'unavailable';
    for (const { receiptId, imageId } of receipts) {
      const entry = entries.find(r => r.receiptId === receiptId);
      const copy = sources.find(r => r.receiptId === receiptId);
      if (!entry && !copy) continue;
      if (entry) assert.equal(entry.file, receiptId + '.receipt.json');
      const exported = entry && readFileSync(join(dir, 'batch', entry.file));
      if (copy && entry) assert.deepEqual(Buffer.from(copy.bundle), exported);
      const bundle = Buffer.from(copy?.bundle ?? exported);
      const image = readFileSync(config.mounts.find(m => m.id === imageId).path);
      const { report, answer } = citeReceiptBundle(JSON.parse(bundle), image, bundle);
      assert.ok(report.ok && report.redactedCaller && report.receiptId === receiptId);
      if (copy) assert.deepEqual(answer, copy.answer);
      if (entry) assert.equal(answer.bundleSha256, entry.bundleSha256);
      const checked = checkQuote({ stdout, image, bundle });
      const selected = receiptId === hits[0].receiptId;
      assert.equal(checked.matched, selected);
      assert.equal(checked.issue, selected ? null : 'different-receipt');
      assert.equal(checked.hits, selected ? 1 : 0);
      if (selected) quote = 'matched';
      verified++;
    }
    return [branch, method, maxAuditRecords, entries.length, verified, quote].join(' | ');
  } finally {
    assert.ok(dirname(dir) === base && realpathSync(dir) === dir);
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

let hint = 'Use node quote/retention.mjs MAIN [PR4208] with trusted built checkouts.';
try {
  const [main, proposal, ...extra] = process.argv.slice(2);
  assert.ok(main && proposal !== '' && !extra.length);
  const { checkQuote } = await import('./inspect.mjs');
  const rows = ['checkout | method | slots | exported | verified + cited | refund quote'];
  const modes = [['main', main, 'search'], ['#4208', proposal, 'search'], ['#4208', proposal, 'searchWithCitations']];
  for (const [branch, root, method] of modes) {
    if (!root) continue;
    for (const slots of [1, 2]) {
      hint = [branch, method, 'slots', slots].join(' ') + ' failed. Check revisions and builds.';
      rows.push(await trial(root, branch, method, slots, checkQuote));
    }
  }
  console.log(rows.join('\n'));
} catch {
  console.error(hint);
  process.exitCode = 1;
}
