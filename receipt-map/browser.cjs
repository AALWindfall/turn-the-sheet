// SPDX-License-Identifier: Apache-2.0
// Optional. Requires Playwright and Chromium or SHEET_BROWSER=firefox.
// Run node receipt-map/browser.cjs [trusted project root] after npm ci.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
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
  const names = new Set(['capture.json', 'display.json', 'first.json', 'paired.json', 'README.txt', 'LICENSE', 'NOTICE']);
  for (let i = 1; i <= count; i++) names.add('pack-' + i + '.v5').add('receipt-' + i + '.json');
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
  assert.equal((await crossCheck(first, 1)).matched, 0);
  await p.click('#switch');
  await p.click('#edit summary');
  await p.click('#damage');
  assert.match(await text('#verdict'), /excerpt changed/);
  const edited = Buffer.from(await p.inputValue('#view'));
  const paired = await download('paired', 2);
  assert.equal(paired.digest, first.digest);
  assert.equal((await crossCheck(paired, 0)).matched, 3);
  assert.equal((await crossCheck(paired, 1, edited)).rows[0].issue, 'text');
  await p.click('[data-mode="only"]');
  const only = await download('only', 1);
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
  await go('[data-case="slate"]');
  await p.click('#switch');
  assert.match(await text('#arrival'), /163-byte.*#4/);
  await p.click('#locate');
  const rule = await text('.hit[open] mark');
  assert.equal(Buffer.byteLength(rule), 163);
  assert.equal(JSON.parse(rule).id, 'paired-sites/1');
  assert.equal(await text('#met'), 'Missed');
  await p.selectOption('#cut', '4');
  assert.equal(await text('#met'), 'Within reach');
  await p.selectOption('#cut', '2');
  await go('#swap');
  assert.match(await text('#arrival'), /163-byte.*#2/);
  assert.equal(await text('#met'), 'Within reach');
  await p.fill('#query', 'paired observation');
  await go('#run');
  assert.equal(await text('#target'), 'Worksheet only');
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
