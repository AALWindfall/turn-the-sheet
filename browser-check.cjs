// SPDX-License-Identifier: Apache-2.0
// Optional Playwright smoke test. Use an installed Chromium or Playwright Firefox.
const { chromium, firefox } = require('playwright');
const { pathToFileURL } = require('node:url');
const { join } = require('node:path');
const { readFileSync } = require('node:fs');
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
  await page.focus('#openReads');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#readCase[open]');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'closeReads');
  const before = await page.inputValue('#back');
  async function checkFinding(key) {
    const id = await page.getAttribute('#choose-' + key, 'aria-describedby');
    const headline = await page.innerText('#readHeadline');
    assert.ok(headline.length > 4);
    assert.equal(id, 'finding-' + key);
    assert.equal(await page.textContent('#' + id), headline);
  }
  await page.click('#compareFiles summary');
  for (const [key, expected, lastTerms, cards] of [
    ['tools', 'review-return', ['ends?', 'ends'], ['Paired observation', 'Blank advances']],
    ['short', 'same-read', ['observation', 'observation'], ['Paired observation', 'Paired observation']],
    ['control', 'review-plan', ['cell?', 'cell'], ['Counting drift', 'Counting drift']],
  ]) {
    await page.click('#choose-' + key);
    assert.equal(await page.getAttribute('#readFinding', 'data-result'), expected);
    await checkFinding(key);
    assert.deepEqual(await page.locator('#readCards .terms code:last-child').allTextContents(), lastTerms);
    assert.deepEqual(await page.locator('#readCards h3').allTextContents(), cards);
    for (const [i, version] of ['0.2.2', '0.2.5'].entries()) {
      const filename = key + '-' + version + '.json';
      const pending = page.waitForEvent('download');
      await page.click('#saveRead' + i);
      const item = await pending;
      assert.equal(item.suggestedFilename(), filename);
      const raw = [];
      for await (const c of await item.createReadStream()) raw.push(c);
      assert.deepEqual(Buffer.concat(raw), readFileSync(join(__dirname, 'study', filename)));
    }
  }
  await page.keyboard.press('Escape');
  assert.equal(await page.inputValue('#back'), before);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'openReads');
  await page.click('#lang');
  await page.click('#openReads');
  assert.match(await page.innerText('#readFinding'), /首条结果/);
  assert.equal(await page.getAttribute('#searchPhrase', 'lang'), 'en');
  for (const width of [320, 390, 640, 880, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    for (const key of ['short', 'control', 'tools']) {
      await page.click('#choose-' + key);
      await checkFinding(key);
      assert.ok(
        await page.evaluate(() => {
          const d = document.getElementById('readCase');
          return d.scrollWidth <= d.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
        }),
        key + ' ' + width
      );
    }
  }
  await page.click('#closeReads');
  await page.click('#lang');
  await page.setInputFiles('#pefFile', join(__dirname, 'practice.pef'));
  await page.waitForSelector('#pef[open]');
  assert.equal(await page.innerText('#pefValue'), '1 24 0 145');
  await page.selectOption('#pefRow', '1');
  assert.equal(await page.innerText('#pefValue'), '0 1 0 0');
  await page.selectOption('#pefRow', '2');
  assert.match(await page.innerText('#pefSpace'), /Short row/);
  await page.selectOption('#pefPage', '2');
  assert.equal(await page.innerText('#pefValue'), '7 8 1247');
  await page.click('#applyPEF');
  assert.equal(await page.inputValue('#front'), '7 8 1247');
  assert.equal(await page.inputValue('#back'), '');
  assert.ok(await page.isChecked('#eight'));
  assert.equal(await page.inputValue('#order'), 'unknown');
  assert.ok(await page.isDisabled('#save'));
  await page.fill('#back', '1458 7 8');
  await page.selectOption('#order', 'scan');
  assert.ok(!(await page.isDisabled('#save')));
  const invalid = ['<xml/>', '<!DOCTYPE pef><pef/>', '<pef>', '<?xml-stylesheet href="file.xml"?><pef/>'];
  for (const s of invalid) {
    await page.setInputFiles('#pefFile', {
      name: 'invalid.pef',
      mimeType: 'application/x-pef+xml',
      buffer: Buffer.from(s),
    });
    await page.waitForSelector('#restored.problem:not(:empty)');
    assert.equal(await page.inputValue('#front'), '7 8 1247');
    assert.equal(await page.inputValue('#back'), '1458 7 8');
    await page.fill('#back', '1458 7 8');
  }
  await page.click('#case0');
  await page.click('#openTour');
  assert.match(await page.innerText('#tourResult'), /catch the slip/);
  for (const [i, outcome] of ['front matches', 'would be wrong', 'catch the slip', 'still fools'].entries()) {
    await page.click('#tour' + i);
    assert.ok((await page.innerText('#tourResult')).includes(outcome));
  }
  await page.click('#seeEvidence');
  assert.equal(await page.locator('#sources details[open]').count(), 3);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'note-spots');
  await page.click('#checkBytes');
  await page.waitForSelector('#byteStatus.agrees');
  assert.match(await page.innerText('#byteStatus'), /16 of 16/);
  assert.equal(
    await page.evaluate(async () => {
      const other = structuredClone(spotBundle);
      other.files['tools-0.2.5.json'] = other.files['tools-0.2.2.json'];
      return checkDigests(other);
    }),
    false
  );
  assert.equal(
    await page.evaluate(async () => {
      const other = structuredClone(spotBundle);
      other.files['files.v5'] = btoa('different bytes');
      return checkDigests(other);
    }),
    false
  );
  for (const [selector, filename] of [
    ['#getImage', 'files.v5'],
    ['#receipt-drift', 'receipt-drift.json'],
  ]) {
    const downloading = page.waitForEvent('download');
    await page.click(selector);
    const published = await downloading;
    assert.equal(published.suggestedFilename(), filename);
    const bytes = [];
    for await (const b of await published.createReadStream()) bytes.push(b);
    assert.deepEqual(Buffer.concat(bytes), readFileSync(join(__dirname, filename)));
  }
  await page.click('#trace > summary');
  await page.check('#strict');
  assert.equal(await page.isVisible('#openSpots'), false);
  assert.match(await page.innerText('#spotIntro'), /No stronger plan/);
  await page.click('#case5');
  assert.ok(await page.isChecked('#strict'));
  await page.click('#openTour');
  assert.match(await page.innerText('#tourResult'), /middle cell/);
  await page.click('#tryHandoff');
  assert.equal(await page.locator('#spotCards fieldset').count(), 5);
  for (const [i, v] of [...'01010'].entries()) await page.check('#s' + i + '-' + v);
  await page.click('#checkPair');
  assert.match(await page.innerText('#spotSummary'), /cell 3 site 4/);
  await page.click('#closeSpots');
  await page.uncheck('#strict');
  await page.click('#openSpots');
  assert.equal(await page.locator('#spotCards fieldset').count(), 4);
  for (const [i, v] of [...'0101'].entries()) await page.check('#s' + i + '-' + v);
  await page.click('#checkPair');
  assert.match(await page.innerText('#spotVerdict'), /punch/);
  await page.click('#closeSpots');
  await page.click('#case0');
  assert.equal(await page.isChecked('#strict'), false);
  await page.click('#openSpots');
  assert.equal(await page.isDisabled('#checkPair'), true);
  assert.match(await page.innerText('#spotInstructions'), /Count all 4 cells/);
  assert.equal(await page.locator('#spotCards fieldset').count(), 6);
  for (const [marks, decision] of [
    ['000110', /conflict/],
    ['010110', /conflict/],
    ['011000', /conflict/],
    ['011010', /scan/],
    ['x00110', /unclear/],
    ['100110', /punch/],
  ]) {
    for (const [i, v] of [...marks].entries()) await page.check('#s' + i + '-' + v);
    await page.click('#checkPair');
    assert.match(await page.innerText('#spotVerdict'), decision);
    if (marks === '011000') {
      assert.match(await page.innerText('#spotSummary'), /cell 1 site 4/);
      assert.equal(await page.locator('#spotCards .checkAgain').count(), 1);
      assert.match(
        await page.locator('#spotCards .checkAgain legend').textContent(),
        /Cell 1 · Site 4 .*Recheck/
      );
    }
    if (marks !== '100110') await page.click('#repeatSpots');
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
  const browser =
    process.env.SHEET_BROWSER === 'firefox'
      ? await firefox.launch({ headless: true })
      : await chromium.launch({
          headless: true,
          executablePath: process.env.CHROMIUM_PATH || undefined,
        });
  console.log(browser.browserType().name(), browser.version());
  try {
    await run(browser);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
