// SPDX-License-Identifier: Apache-2.0
// Optional Playwright checks. Only the example files in the local project
// are used. See README.md for browser selection and prerequisites.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, firefox } = require('playwright');

const browserName = process.env.SHEET_BROWSER;
const edge = process.env.CHROMIUM_PATH;
const project = resolve(process.argv[2] || join(__dirname, '..'));
const local = name => pathToFileURL(join(project, name)).href;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

async function scenarios(page, file) {
  await page.goto(file);
  await page.waitForSelector('#demo');
  assert.equal(await page.getAttribute('html', 'lang'), 'en');
  for (const width of [1366, 390, 320]) {
    await page.setViewportSize({ width, height: 820 });
    const visible = await page.locator('.summary').isVisible();
    assert.equal(visible, width < 500);
    if (visible) {
      const { y, height } = await page.locator('#proposed-short').boundingBox();
      assert(y + height < 400);
      assert(await page.locator('nav .pr').isVisible());
    }
    for (const lang of ['en', 'zh-Hans']) {
      if (await page.getAttribute('html', 'lang') !== lang) await page.click('#lang');
      for (const [index, actual] of ['no', 'yes', 'yes'].entries()) {
        await page.locator('[data-case]').nth(index).click();
        for (const edited of [false, true]) {
          for (const [panel, status] of [['maincard', actual], ['prcard', 'yes']]) {
            const expected = edited ? 'no' : status;
            assert.equal(await page.getAttribute('#' + panel, 'data-match'), expected);
            const small = panel === 'maincard' ? '#original-short' : '#proposed-short';
            assert.equal(await page.getAttribute(small, 'data-match'), expected);
          }
          assert.equal(await page.innerText('#sentence mark'), edited ? '14 days' : '30 days');
          assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          await page.click('#edit');
        }
      }
      assert.notEqual(await page.innerText('#printed'), await page.innerText('#attached'));
      await page.click('#swap');
      assert.equal(await page.innerText('#printed'), await page.innerText('#attached'));
      await page.click('#swap');
    }
  }
  await page.click('#edit');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  const digest = sha(readFileSync(await download.path()));
  assert.equal(digest, await page.textContent('#digest'));
  assert.equal(digest, '2f8effb3ce057dff339fc486788bb600ce4fb0ffe4496771ff0389dd4e665a21');
}

async function checkFiles(page, records) {
  const choose = async (selector, data) => {
    const suffix = selector === '#image' ? 'v5' : 'json';
    await page.setInputFiles(selector, {
      name: 'private-file.' + suffix, mimeType: 'application/octet-stream', buffer: Buffer.from(data),
    });
  };
  const read = key => records.files.get(key);
  await page.setViewportSize({ width: 390, height: 680 });
  const base = 'windows-first/pr4512/';
  const shown = read(base + 'stdout.json');
  const pack = read('support-policy.v5');
  const receipt = read(base + 'support-policy.receipt.json');
  await page.goto(local('Quote-check.html') + '#files-en');
  await page.reload();
  await page.waitForSelector('#stdout');
  assert.equal(await page.getAttribute('html', 'lang'), 'en');
  const verify = async (a, b, c, expected, match = false) => {
    await choose('#stdout', a);
    await choose('#image', b);
    await choose('#bundle', c);
    assert.equal(await page.textContent('#answer'), '');
    await page.click('#inspect');
    await page.waitForSelector('#answer b');
    assert.equal(await page.getAttribute('#answer', 'data-match'), match ? 'yes' : 'no');
    const rect = await page.locator('#answer').boundingBox();
    assert.ok(rect.y >= -1 && rect.y + rect.height <= 681, 'Check result fell outside the short viewport');
    const answer = await page.textContent('#answer');
    assert.match(answer, expected);
    assert.doesNotMatch(answer, /qr_|sha256|refunds|private-|30 days|14 days/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  };
  await verify(shown, pack, receipt, /55 bytes match/, true);
  await verify(Buffer.concat([Buffer.from([239, 187, 191]), shown]), pack, receipt, /in this receipt/, true);
  await verify(Buffer.from(Buffer.from(shown).toString(), 'utf16le'), pack, receipt, /UTF-16/);
  await verify(JSON.stringify({ structuredContent: { hits: [JSON.parse(Buffer.from(shown))] } }), pack, receipt, /single|one original hit/);
  await verify(shown, pack, read('policy-only/main/support-policy.receipt.json'), /printed receipt ID differs/);
  const json = JSON.parse(Buffer.from(shown));
  json.excerpt = json.quoteCheck.editedQuote;
  await verify(JSON.stringify(json), pack, receipt, /First difference at byte/);
  await verify(read('windows-first/main/stdout.json'), read('skills.v5'),
    read('windows-first/main/skills.receipt.json'), /zero hits/);
  await verify(shown, read('skills.v5'), receipt, /Could not check/);
  await verify('{"excerpt":"private-xyz"', pack, receipt, /UTF-8 JSON/);
  await verify(shown, pack, 'private-', /Check the V5/);
  await verify(shown, pack, Buffer.alloc(4 * 1024 * 1024 + 1), /MiB/);
  await page.click('#lang');
  assert.match(await page.textContent('#answer'), /无法核验/);
  await page.click('#clear');
  assert.equal(await page.textContent('#answer'), '');
  assert.deepEqual(await page.locator('input').evaluateAll(items => items.map(e => e.files.length)), [0, 0, 0]);
}

(async () => {
  const { records } = await import(local('quote/data.mjs'));
  const browser = browserName === 'firefox' ? await firefox.launch() :
    await chromium.launch(edge ? { executablePath: edge } : {});
  const temp = mkdtempSync(join(tmpdir(), 'quote-page-'));
  try {
    const ctx = await browser.newContext({ offline: true, locale: 'en-US', serviceWorkers: 'block' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    const unexpected = [];
    page.on('pageerror', e => unexpected.push(e.name));
    page.on('request', r => {
      if (!/^(file:|data:|blob:)/.test(r.url())) unexpected.push('unexpected request');
    });
    await scenarios(page, local('Quote-check.html'));
    await checkFiles(page, records);

    // An altered data block must not show either the demo or the file form.
    const original = readFileSync(join(project, 'Quote-check.html'), 'utf8');
    const broken = original.replace('"recording":"', '"recording":"1');
    assert.notEqual(broken, original);
    const target = join(temp, 'changed.html');
    writeFileSync(target, broken, { flag: 'wx', mode: 0o600 });
    await page.goto(pathToFileURL(target).href);
    await page.waitForSelector('#check.fail');
    assert.equal(await page.isVisible('#demo'), false);
    assert.equal(await page.isVisible('#files'), false);
    assert.deepEqual(unexpected, []);
    console.log('Quote check OK. Offline replay, swapped ID, ZIP, local files and changed data.');
  } finally {
    await browser.close();
    rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
