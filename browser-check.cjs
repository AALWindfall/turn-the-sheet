// SPDX-License-Identifier: Apache-2.0
// Optional Playwright smoke test. Use a local Chromium executable or the installed Playwright browser.
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const { join } = require('node:path');
const assert = require('node:assert/strict');
async function run(browser) {
  const { readReport } = await import('./report.mjs');
  const context = await browser.newContext({ offline: true, locale: 'en-US', acceptDownloads: true });
  const page = await context.newPage();
  const file = pathToFileURL(join(__dirname, 'Turn-the-Sheet.html')).href;
  const failures = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', (error) => failures.push(error.message));
  page.on('request', (r) => {
    if (r.url() !== file && !r.url().startsWith('blob:')) failures.push('Unexpected request');
  });
  await page.goto(file);
  await page.click('#openSpots');
  assert.equal(await page.isDisabled('#checkPair'), true);
  assert.match(await page.innerText('#spotInstructions'), /site 1 .*cells 1 and 4/);
  for (const [marks, decision] of [
    ['00', /conflict/],
    ['01', /scan/],
    ['x0', /unclear/],
    ['10', /punch/],
  ]) {
    await page.check('#s0-' + marks[0]);
    await page.check('#s1-' + marks[1]);
    await page.click('#checkPair');
    assert.match(await page.innerText('#spotVerdict'), decision);
    if (marks !== '10') await page.click('#repeatSpots');
  }
  const savePair = page.waitForEvent('download');
  await page.click('#saveSpots');
  const pairDownload = await savePair;
  const parts = [];
  for await (const part of await pairDownload.createReadStream()) parts.push(part);
  const data = Buffer.concat(parts);
  assert.equal(JSON.parse(data.toString('utf8')).evaluation.decision, 'punch');
  await page.click('#inspectPair');
  assert.equal(await page.inputValue('#order'), 'unknown');
  await page.click('#case1');
  await page.setInputFiles('#record', {
    name: 'sheet-observations.json',
    mimeType: 'application/json',
    buffer: data,
  });
  await page.waitForSelector('#observation[open]');
  assert.match(await page.innerText('#spotVerdict'), /punch/);
  await page.click('#closeSpots');
  await page.click('#case0');
  assert.deepEqual(await page.locator('#modes code').allInnerTexts(), ['145 0 24 1', '1 24 0 145']);
  await page.click('#interpret1');
  assert.equal(await page.inputValue('#order'), 'unknown');
  assert.equal(await page.isDisabled('#pos1'), true);
  const pending = page.waitForEvent('download');
  await page.click('#save');
  const download = await pending;
  const chunks = [];
  for await (const part of await download.createReadStream()) chunks.push(part);
  const original = Buffer.concat(chunks);
  const report = readReport(original.toString('utf8'));
  assert.equal(report.rechecked, true);
  assert.equal(report.comparison.outcome, 'askOrder');
  await page.click('#case1');
  assert.deepEqual(await page.locator('#diff td').allInnerTexts(), [
    'Extra',
    '3',
    'B3 · 2',
    'F2 · 5',
    'Missing',
    '3',
    'B3 · 5',
    'F2 · 2',
  ]);
  await page.click('#pos2');
  await page.click('#pos5');
  assert.equal(await page.inputValue('#back'), '124 0 15 4');
  await page.click('#undo');
  await page.click('#undo');
  assert.equal(await page.inputValue('#back'), '124 0 12 4');
  await page.click('#first');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'back-0');
  const load = async (buffer) => {
    await page.setInputFiles('#record', { name: 'sheet-check.json', mimeType: 'application/json', buffer });
    await page.waitForFunction(() => document.getElementById('restored').textContent.length > 0);
  };
  const wrong = JSON.parse(original.toString('utf8'));
  wrong.comparison.outcome = 'match';
  await load(Buffer.from(JSON.stringify(wrong)));
  assert.match(await page.innerText('#restored'), /disagrees/);
  assert.equal(await page.inputValue('#back'), '124 0 12 4');
  await page.click('#reset');
  await load(original);
  assert.equal(await page.inputValue('#order'), 'unknown');
  await page.click('#case4');
  await page.fill('#front', '⠀⠁⠀⠀');
  await page.fill('#back', '⠀⠀⠈');
  assert.equal(await page.isDisabled('#save'), true);
  await page.fill('#back', '⠀⠀⠈⠀');
  assert.equal(await page.isDisabled('#save'), false);
  await page.fill('#front', '⣿'.repeat(64));
  await page.fill('#back', '⠀'.repeat(64));
  await page.selectOption('#order', 'unknown');
  assert.equal(await page.locator('#diff tbody tr').count(), 512);
  for (const lang of ['en', 'zh-CN']) {
    if (lang === 'zh-CN') await page.click('#lang');
    assert.equal(await page.locator('html').getAttribute('lang'), lang);
    for (const width of [320, 390, 768, 851, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))));
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        lang + ' ' + width
      );
    }
  }
  await context.close();
  assert.deepEqual(failures, []);
  console.log('Offline browser checks passed.');
}
(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  try {
    await run(browser);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
