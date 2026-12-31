// SPDX-License-Identifier: Apache-2.0
// Optional. Requires Playwright and Chromium or SHEET_BROWSER=firefox.
// Run node receipt-map/browser.cjs [trusted project root] after npm ci.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { crc32 } = require('node:zlib');
const { chromium, firefox } = require('playwright');

const root = resolve(process.argv[2] || join(__dirname, '..'));
const url = pathToFileURL(join(root, 'Receipt-map.html')).href;
const sha = data => createHash('sha256').update(data).digest('hex');

// Only the fixed names and STORE format emitted by our own page.
function unpack(zip, count) {
  const names = count === 'hit' ? new Set(['stdout.json', 'image.v5', 'receipt.json', 'README.txt', 'LICENSE', 'NOTICE']) :
    new Set(['capture.json', 'display.json', 'first.json', 'paired.json', 'README.txt', 'LICENSE', 'NOTICE']);
  for (let i = 1; i <= (count === 'hit' ? 0 : count); i++) names.add('pack-' + i + '.v5').add('receipt-' + i + '.json');
  const files = new Map();
  let pos = 0;
  while (names.size) {
    assert.equal(zip.readUInt32LE(pos), 0x04034b50);
    assert.equal(zip.readUInt32LE(pos + 6), 0); // No flags or compression.
    const size = zip.readUInt32LE(pos + 18);
    assert.equal(size, zip.readUInt32LE(pos + 22));
    const end = pos + 30 + zip.readUInt16LE(pos + 26);
    const name = zip.toString('utf8', pos + 30, end);
    assert(names.delete(name), 'Unexpected or repeated ZIP member');
    const start = end + zip.readUInt16LE(pos + 28);
    const bytes = zip.subarray(start, start + size);
    assert.equal(bytes.length, size);
    assert.equal(crc32(bytes), zip.readUInt32LE(pos + 14));
    files.set(name, bytes);
    pos = start + size;
  }
  assert.equal(zip.readUInt32LE(pos), 0x02014b50);
  assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50);
  assert.equal(zip.readUInt16LE(zip.length - 12), files.size);
  return files;
}

async function exercise(browser) {
  const ctx = await browser.newContext({ offline: true, locale: 'en-US', acceptDownloads: true, serviceWorkers: 'block' });
  const errors = [];
  await ctx.route(/^https?:\/\//, route => {
    errors.push('network request');
    return route.abort();
  });
  const p = await ctx.newPage();
  p.on('request', req => {
    if (req.url() !== url && !/^(blob|data):/.test(req.url())) errors.push('unexpected request');
  });
  p.on('pageerror', e => errors.push(e.name));
  p.setDefaultTimeout(30000);
  const text = selector => p.locator(selector).textContent();
  const scores = () => p.locator('#modes strong').allTextContents();
  async function go(selector) {
    if (selector) await p.click(selector);
    await p.waitForSelector('#results:not([hidden]), #warning:not([hidden])');
    assert.equal(await text('#warning'), '');
  }
  async function download(mode, count) {
    assert.equal(await p.getAttribute('[data-mode="' + mode + '"]', 'aria-pressed'), 'true');
    const digest = await text('#digest');
    const [item] = await Promise.all([p.waitForEvent('download'), p.click('#download')]);
    assert.equal(item.suggestedFilename(), 'sheet-' + mode + '-' + digest.slice(0, 10) + '.zip');
    const files = unpack(readFileSync(await item.path()), count);
    await item.delete();
    assert.equal(sha(files.get('capture.json')), digest);
    assert.deepEqual(files.get('display.json'), files.get(mode === 'first' ? 'first.json' : 'paired.json'));
    return { files, digest, response: JSON.parse(files.get('capture.json')).response };
  }
  async function lessonZip(top, state, ids, sources = 2) {
    if (!(await p.locator('#takeaway').evaluate(n => n.open))) await p.click('#takeaway summary');
    const digest = await text('#lesson-digest');
    assert.equal(digest, await text('#digest'));
    const folder = 'sheet-reader-' + top + '-' + digest.slice(0, 10);
    const key = 'worksheet:' + top + ':' + digest;
    const zipped = 'node review.mjs ' + folder + '.zip ' + key;
    assert.equal(await text('#lesson-key'), key);
    assert.equal(await text('#zip-command'), zipped);
    const command = await text('#lesson-command');
    assert.equal(command, 'node review.mjs ' + folder + ' ' + digest + ' --top ' + top + ' --worksheet');
    assert.equal(await p.getAttribute('#lesson', 'data-state'), state);
    const [item] = await Promise.all([p.waitForEvent('download'), p.click('#save-view')]);
    assert.equal(item.suggestedFilename(), 'sheet-reader-' + top + '-' + digest.slice(0, 10) + '.zip');
    const packet = readFileSync(await item.path());
    const files = unpack(packet, sources);
    await item.delete();
    assert.equal(sha(files.get('capture.json')), digest);
    const display = JSON.parse(files.get('display.json'));
    const paired = JSON.parse(files.get('paired.json'));
    assert.deepEqual(display.rows, paired.rows.slice(0, top));
    assert.deepEqual(display.sources, paired.sources);
    assert.deepEqual(display.rows.map(h => h.imageId), ids);
    const cwd = mkdtempSync(join(tmpdir(), 'sheet-lesson-'));
    const dir = join(cwd, folder);
    try {
      mkdirSync(dir);
      writeFileSync(join(cwd, 'review.mjs'), readFileSync(join(root, 'review.mjs')), { flag: 'wx' });
      for (const [name, data] of files) writeFileSync(join(dir, name), data, { flag: 'wx', mode: 0o600 });
      const check = (expected, ...args) => {
        const cli = spawnSync(process.execPath, [join(root, 'receipt-map/check.mjs'), dir, digest, ...args],
          { windowsHide: true, encoding: 'utf8', timeout: 30000 });
        assert.equal(cli.status, expected, cli.stderr || cli.stdout);
        assert.doesNotMatch(cli.stdout + cli.stderr, /paired observation|qr_|sha256-|skills|private/);
        return JSON.parse(cli.stdout);
      };
      const result = check(state === 'ask' ? 0 : 1, '--worksheet', '--top', String(top));
      // Replay the exact displayed arguments without a shell or installed dependencies.
      assert.ok(files.get('README.txt').toString().includes('node review.mjs DIRECTORY CAPTURE_SHA256 --top ' + top));
      const portable = spawnSync(process.execPath, command.split(' ').slice(1),
        { cwd, windowsHide: true, encoding: 'utf8', timeout: 30000 });
      assert.equal(portable.status, state === 'ask' ? 0 : 1, portable.stderr);
      assert.deepEqual(JSON.parse(portable.stdout), result);
      writeFileSync(join(cwd, folder + '.zip'), packet, { flag: 'wx', mode: 0o600 });
      const direct = spawnSync(process.execPath, zipped.split(' ').slice(1),
        { cwd, windowsHide: true, encoding: 'utf8', timeout: 30000 });
      assert.equal(direct.status, portable.status, direct.stderr);
      assert.equal(direct.stdout, portable.stdout);
      await p.click('#check-view');
      assert.equal(await p.inputValue('#pin'), key);
      assert.equal(await p.locator('#files').evaluate(x => x.files.length), 0);
      assert.ok(await p.isHidden('#manual'));
      assert.ok(await p.isHidden('#report'));
      await p.setInputFiles('#files', join(cwd, folder + '.zip'));
      await p.locator('#inspect').press('Enter');
      await p.waitForSelector('#report:not([hidden])');
      assert.deepEqual(JSON.parse(await text('#report')), result);
      assert.equal(await p.getAttribute('#audit-head', 'data-state'), result.ok ? 'ok' : 'wait');
      assert.ok((await text('#audit-rule')).includes(result.request.bytes + '/163'));
      assert.doesNotMatch(await text('#report'), /qr_|sha256-|paired observation|private|simulated/);
      if (state === 'missed') {
        // Same capture, different agreed view. Changing the reference
        // invalidates the report, even when both raw digests are identical.
        await p.fill('#pin', 'worksheet:4:' + digest);
        assert.equal(await text('#report'), '');
        assert.ok(await p.isHidden('#audit-head'));
        await p.click('#inspect');
        await p.waitForSelector('#report:not([hidden])');
        assert.equal(JSON.parse(await text('#report')).request, null);
        assert.match(await text('#audit-count'), /Received 2 rows, expected 4/);
        const error = async pattern => {
          await p.click('#inspect');
          await p.waitForSelector('#audit-head[data-state="error"]');
          assert.match(await text('#audit-result'), pattern);
          assert.equal(await text('#report'), '');
          assert.equal(await text('#audit-rule'), '');
        };
        await p.fill('#pin', 'worksheet:2:' + '0'.repeat(64));
        await error(/SHA-256 does not match/);
        await p.fill('#pin', key);
        await p.setInputFiles('#files', [join(cwd, folder + '.zip'), join(dir, 'capture.json')]);
        await error(/single ZIP by itself/);
        const displayOnly = async sources => {
          const json = JSON.stringify({ ...display, sources });
          await p.setInputFiles('#files', [...files].map(([name, bytes]) => ({
            name, mimeType: 'application/octet-stream', buffer: name === 'display.json' ? Buffer.from(json) : bytes,
          })));
          await p.click('#inspect');
          await p.waitForSelector('#report:not([hidden])');
          const { delivery, request } = JSON.parse(await text('#report'));
          assert.equal(request, null);
          assert.equal(delivery.matched, top);
          assert.deepEqual(delivery.issues, ['ledger']);
          return text('#audit-result');
        };
        assert.match(await displayOnly(display.sources.slice(0, 1)), /Check source 2.*no hits/);
        assert.match(await displayOnly([...display.sources, display.sources[0]]), /Extra source/);
        await p.fill('#pin', digest);
        assert.ok(await p.isVisible('#manual'));
        assert.equal(await p.inputValue('#top'), '');
        assert.equal(await p.isChecked('#worksheet-check'), false);
      }
      await p.click('#clear');
      assert.equal(await p.inputValue('#pin'), '');
      assert.equal(await text('#report'), '');
      assert.equal(await text('#audit-count'), '');
      assert.equal(result.request.state, state);
      assert.equal(result.delivery.ok, true);
      assert.deepEqual(result.delivery, check(0, '--top', String(top)));
      if (state === 'ask') assert.deepEqual(result.request.pair, { left: 1, right: 4, site: 1 });
      if (state === 'short') assert.equal(result.request.bytes, 162);
      if (display.rows.length < paired.rows.length) assert.equal(check(1, '--worksheet').request, null);
      const edited = structuredClone(display);
      edited.rows[0].excerpt += 'private';
      writeFileSync(join(dir, 'changed.json'), JSON.stringify(edited), { flag: 'wx', mode: 0o600 });
      assert.equal(check(1, '--top', String(top), '--display', join(dir, 'changed.json'), '--worksheet').request, null);
    } finally {
      rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });
    }
    return { display, digest };
  }

  async function oneHit(rank, source, capture) {
    const row = p.locator('.hit').nth(rank - 1);
    if (!(await row.evaluate(el => el.open))) await row.locator('summary').click();
    const [item] = await Promise.all([p.waitForEvent('download'), row.locator('button[data-hit]').click()]);
    assert.match(item.suggestedFilename(), new RegExp('^sheet-hit-' + rank + '-[0-9a-f]{10}[.]zip$'));
    const files = unpack(readFileSync(await item.path()), 'hit');
    await item.delete();
    assert.ok(files.get('README.txt').toString().includes('node review.mjs --quote DIR/stdout.json'));
    const hit = JSON.parse(files.get('stdout.json'));
    assert.equal(hit.imageId, source);
    if (capture) {
      assert.deepEqual(hit, capture.response.hits[rank - 1]);
      const i = capture.response.receipts.findIndex(r => r.receiptId === hit.receiptId) + 1;
      assert.deepEqual(files.get('image.v5'), capture.files.get('pack-' + i + '.v5'));
      assert.deepEqual(files.get('receipt.json'), capture.files.get('receipt-' + i + '.json'));
    }
    const { checkQuote } = await import(pathToFileURL(join(root, 'quote/inspect.mjs')).href);
    const result = checkQuote({
      stdout: files.get('stdout.json'), image: files.get('image.v5'), bundle: files.get('receipt.json'),
    });
    assert.equal(result.matched, true, JSON.stringify(result));
    assert.equal(result.bytes, Buffer.byteLength(hit.excerpt));
    assert.equal(result.location, 'complete');
    return hit;
  }
  async function crossCheck({ files, digest }, code, display = files.get('display.json')) {
    const dir = mkdtempSync(join(tmpdir(), 'sheet-browser-'));
    try {
      const inputs = [];
      for (const [name, data] of files) {
        if (!/^(capture\.json|display\.json|pack-[12]\.v5|receipt-[12]\.json)$/.test(name)) continue;
        const path = join(dir, name);
        writeFileSync(path, name === 'display.json' ? display : data, { flag: 'wx', mode: 0o600 });
        inputs.push(path);
      }
      const cli = spawnSync(process.execPath, [join(root, 'receipt-map/check.mjs'), dir, digest],
        { windowsHide: true, encoding: 'utf8', timeout: 30000 });
      assert.equal(cli.status, code, cli.stderr);
      await p.fill('#pin', digest);
      await p.setInputFiles('#files', inputs);
      assert(await p.isHidden('#report'));
      await p.click('#inspect');
      await p.waitForSelector('#report:not([hidden]), #audit-result.fail');
      const report = JSON.parse(await text('#report'));
      assert.deepEqual(report, JSON.parse(cli.stdout));
      assert.equal(report.ok, code === 0);
      await p.click('#clear');
      return report;
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  }

  await p.goto(url);
  await go();
  assert.deepEqual(await scores(), ['0/3', '3/3', '3/3']);
  await p.click('#export summary');
  await p.click('#jump');
  const first = await download('first', 2);
  const raw = await oneHit(1, 'skills', first);
  assert.equal((await crossCheck(first, 1)).matched, 0);
  await p.click('#switch');
  await p.click('#edit summary');
  await p.click('#damage');
  assert.match(await text('#verdict'), /excerpt changed/);
  const edited = Buffer.from(await p.inputValue('#view'));
  const paired = await download('paired', 2);
  assert.deepEqual(await oneHit(1, 'skills', paired), raw);
  assert.equal(paired.digest, first.digest);
  assert.equal((await crossCheck(paired, 0)).matched, 3);
  assert.equal((await crossCheck(paired, 1, edited)).rows[0].issue, 'text');
  await p.click('[data-mode="only"]');
  const only = await download('only', 1);
  assert.notEqual((await oneHit(1, 'skills', only)).receiptId, raw.receiptId);
  assert.notEqual(only.digest, first.digest);
  assert.equal((await crossCheck(only, 0)).verified, 1);
  const windows = run => run.response.hits.filter(h => h.imageId === 'skills')
    .map(h => [h.objectId, h.start, h.end, h.excerpt]);
  assert.deepEqual(windows(only), windows(first));

  await p.click('#switch');
  await go('#switch');
  assert.deepEqual(await scores(), ['3/6', '6/6', '3/3']);
  assert.equal(await p.getAttribute('[data-mode="paired"]', 'aria-pressed'), 'true');
  assert.equal(await text('#met'), 'Missed');
  await p.click('#locate');
  const git = await text('.hit[open] mark');
  assert.equal(Buffer.byteLength(git), 201);
  await p.click('#switch');
  assert.equal(await text('#met'), 'Within reach');
  assert.equal(await text('.hit:first-child mark'), git);
  await go('[data-case="none"]');
  assert.deepEqual(await scores(), ['1/2', '2/2', '1/1']);
  await go('[data-case="alias"]');
  assert.deepEqual(await scores(), ['0/6', '6/6', '3/3']);
  const mirror = await oneHit(1, 'mirror');
  const original = await oneHit(4, 'skills');
  assert.equal(mirror.excerpt, original.excerpt);
  assert.notEqual(mirror.receiptId, original.receiptId);
  await go('[data-case="slate"]');
  assert.match(await text('#arrival'), /163-byte.*#4/);
  await p.click('#locate');
  const rule = await text('.hit[open] mark');
  assert.equal(Buffer.byteLength(rule), 163);
  assert.equal(JSON.parse(rule).id, 'paired-sites/1');
  assert.ok((await oneHit(4, 'slate')).excerpt.endsWith(rule));
  const missed = await lessonZip(2, 'missed', ['skills', 'skills']);
  await p.selectOption('#cut', '4');
  assert.equal(await p.getAttribute('#lesson', 'data-state'), 'ask');
  assert.equal(await text('#lesson-digest'), missed.digest);
  assert.equal(await text('#lesson-key'), 'worksheet:4:' + missed.digest);
  await p.selectOption('#cut', '2');
  await go('#swap');
  assert.match(await text('#arrival'), /163-byte.*#2/);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.click('#lang');
  await p.selectOption('#cut', '1');
  assert.equal(await p.getAttribute('#lesson', 'data-state'), 'missed');
  assert.equal(await text('#next-test'), '读到第 2 条');
  await p.locator('#next-test').press('Enter');
  assert.equal(await p.inputValue('#cut'), '2');
  const focusInView = () => p.evaluate(() => {
    const rect = document.activeElement.getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= innerHeight;
  });
  assert.ok(await focusInView());
  const onTime = await lessonZip(2, 'ask', ['slate', 'slate']);
  assert.notEqual(missed.digest, onTime.digest);
  assert.equal(await p.locator('#cells .ask').count(), 2);
  await p.click('[data-marks="10"]');
  assert.match(await text('#simulated'), /右到左/);
  assert.equal(await text('#lesson-digest'), onTime.digest);
  await p.evaluate(() => { location.hash = 'worksheet-en'; });
  await p.waitForFunction(() => document.documentElement.lang === 'en');
  assert.match(await text('#simulated'), /right-to-left/);
  await p.evaluate(() => { location.hash = 'worksheet-zh'; });
  await p.waitForFunction(() => document.documentElement.lang === 'zh-Hans');
  assert.match(await text('#simulated'), /右到左/);
  assert.equal(await text('#lesson-digest'), onTime.digest);
  await p.locator('#evidence').press('Enter');
  assert.equal(await p.evaluate(() => location.hash), '#worksheet-zh');
  assert.ok(await p.locator('#hits .hit:first-child summary').evaluate(e => e === document.activeElement));
  assert.ok(await focusInView());
  assert.equal(await text('#lesson-digest'), onTime.digest);
  await p.click('#lang');
  await go('#next-test');
  assert.equal(await p.locator('#cells .ask').count(), 0);
  assert.equal(await text('#simulated'), '');
  const short = await lessonZip(2, 'short', ['slate', 'slate']);
  assert.notEqual(short.digest, onTime.digest);
  assert.equal(short.display.rows[1].end, 1199);
  assert.equal(short.display.rows[1].excerpt + '}', onTime.display.rows[1].excerpt);
  assert.notEqual(short.display.rows[1].receiptId, onTime.display.rows[1].receiptId);
  await go('#next-test');
  await p.click('[data-mode="first"]');
  assert.equal(await p.getAttribute('#lesson', 'data-state'), 'ids');
  assert.equal(await p.isVisible('#save-view'), false);
  await p.locator('#next-test').press('Enter');
  assert.equal(await p.getAttribute('#lesson', 'data-state'), 'ask');
  assert.ok(await focusInView());
  await p.click('[data-mode="only"]');
  await lessonZip(2, 'ask', ['slate', 'slate'], 1);
  await go('#other');
  assert.ok(await p.isHidden('#lesson'));
  assert.ok(await focusInView());
  await go('#other');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'lesson-title');
  assert.ok(await focusInView());
  await p.fill('#query', 'paired observation');
  assert.ok(await p.isHidden('#lesson'));
  await go('#run');
  assert.equal(await text('#target'), 'Worksheet only');
  assert.ok(await p.isHidden('#lesson'));
  await p.reload();
  await go();
  assert.equal(await p.getAttribute('html', 'lang'), 'zh-Hans');
  assert.equal(await p.getAttribute('#lesson', 'data-state'), 'missed');
  assert.deepEqual(errors, []);
  await ctx.close();
}

(async () => {
  const browser = process.env.SHEET_BROWSER === 'firefox' ? await firefox.launch() :
    await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    await exercise(browser);
    console.log(browser.browserType().name(), browser.version(), 'offline ZIP and CLI checks passed');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
