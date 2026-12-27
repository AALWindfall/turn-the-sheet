// SPDX-License-Identifier: Apache-2.0
// Optional. Uses the same Playwright setup as the root browser-check.cjs.
const { chromium, firefox } = require('playwright');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');

async function testPage(browser, width, locale) {
  const ctx = await browser.newContext({ offline: true, acceptDownloads: true, locale, viewport: { width, height: 880 } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  const errors = [];
  const file = f => join(__dirname, f);
  const url = pathToFileURL(file('Check-the-rule.html')).href;
  p.on('pageerror', e => errors.push(e.message));
  p.on('request', req => {
    if (req.url() !== url && !req.url().startsWith('blob:')) errors.push('external request');
  });
  const expect = async (sel, count) => assert.equal(await p.locator(sel).count(), count, sel);
  const set = (id, path) => p.locator('#' + id).setInputFiles(file(path));
  const click = id => p.locator('#' + id).click();
  const overflow = async () => assert.equal(await p.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  ), false);
  await p.goto(url);
  await p.waitForSelector('.cards');
  await expect('.sheet.pass', 1);
  await expect('.chosen', 2);
  await expect('.ghost', 1);
  assert.deepEqual(await p.locator('.score b').allTextContents(), ['162','163']);
  await overflow();
  const decision = async pattern => {
    assert.ok(await p.locator('#status').evaluate(el => el === document.activeElement));
    assert.match(await p.locator('#status').innerText(), pattern);
    assert.ok(await p.locator('#status').evaluate(el => !el.closest('[role="status"],[aria-live]')));
    const message = p.locator('[role="status"]');
    if (await p.locator('#choice').isVisible()) {
      assert.match(await message.textContent(), /Retest|复测/);
    } else {
      assert.equal(await message.textContent(), await p.locator('#status').textContent());
    }
    assert.equal(await message.locator('*').count(), 0);
    await overflow();
  };
  await p.locator('#rule').press('Tab');
  await p.keyboard.press('Tab');
  await decision(/upper-left site of cells 1 and 4|左上点，格号为 1 和 4/);
  await p.keyboard.press('Shift+Tab');
  assert.ok(await p.locator('#card').evaluate(el => el === document.activeElement));
  const expected = JSON.parse(readFileSync(file('review.json')));
  delete expected.probe;
  delete expected.need[0].byRank;
  const whole = { ...expected };
  delete whole.need;
  const verifyDraft = async value => {
    if (!(await p.locator('#handoff').evaluate(el => el.open))) await p.click('#handoff summary');
    const pending = p.waitForEvent('download');
    await click('save');
    const result = await pending;
    assert.equal(result.suggestedFilename(),'check.json');
    const chunks = [];
    for await (const chunk of await result.createReadStream()) chunks.push(chunk);
    assert.deepEqual(JSON.parse(Buffer.concat(chunks)),value);
    await result.delete();
    await overflow();
  };
  await verifyDraft(expected);
  await p.locator('#card').press('Space');
  await expect('.sheet.pass', 0);
  assert.match(await p.locator('#status').textContent(), /147/);
  assert.match(await p.locator('#status').textContent(), /146/);
  await p.keyboard.press('Tab');
  await decision(/147.*146/);
  await expect('.chosen', 0);
  await verifyDraft(whole);
  await p.locator('#rule').press('Enter');
  await expect('.chosen', 2);
  await click('language');
  assert.equal(await p.locator('html').getAttribute('lang'), locale === 'en-US' ? 'zh-Hans' : 'en');
  await overflow();
  await click('language');
  await p.locator('#proof summary').click();
  const names = ['../files.v5','../receipt-spots.json','current.json','retest.json'];
  for (const [i, path] of names.entries()) {
    const pending = p.waitForEvent('download');
    await p.locator('.download').nth(i).click();
    const download = await pending;
    const chunks = [];
    for await (const chunk of await download.createReadStream()) chunks.push(chunk);
    assert.deepEqual(Buffer.concat(chunks), readFileSync(file(path)));
    await download.delete();
  }
  const saved = p.waitForEvent('download');
  await click('sampleCite');
  const pointer = await saved;
  assert.equal(pointer.suggestedFilename(),'review.cite.json');
  const chunks = [];
  for await (const chunk of await pointer.createReadStream()) chunks.push(chunk);
  const bytes = Buffer.concat(chunks);
  assert.deepEqual(JSON.parse(bytes), JSON.parse(readFileSync(file('../evidence.json'))).spots.cite);
  await pointer.delete();
  await click('local');
  await expect('.chosen', 0);
  await set('image', '../files.v5');
  await set('old', '../receipt-spots.json');
  await set('fresh', 'retest.json');
  await p.locator('#check').press('Enter');
  await p.waitForSelector('tbody');
  assert.match(await p.locator('tbody').textContent(), /1,200\s*\/\s*1,346/);
  await p.locator('#check').press('Tab');
  assert.ok(await p.locator('#jump').evaluate(el => el === document.activeElement));
  await p.keyboard.press('Enter');
  await decision(/1 \/ 1/);
  await verifyDraft(whole);
  // The saved pointer selects one exact file, even among valid exports.
  await p.locator('#approved summary').click();
  const citation = { name: 'review.cite.json', mimeType: 'application/json', buffer: bytes };
  await p.setInputFiles('#citation', citation);
  await expect('table',0);
  await click('check');
  await p.waitForSelector('tbody');
  assert.match(await p.locator('#status').textContent(), /Saved citation matched|已匹配保存的引用/);
  await overflow();
  await set('old','current.json');
  await click('check');
  await p.waitForSelector('#status.error');
  assert.match(await p.locator('#status').textContent(), /saved citation|保存的引用/);
  await expect('table',0);
  assert.equal(await p.locator('#request').textContent(),'');
  assert.ok(await p.locator('#handoff').isHidden());
  await set('old','../receipt-spots.json');
  await p.setInputFiles('#citation', { ...citation, buffer: Buffer.alloc(16385,32) });
  await click('check');
  await p.waitForSelector('#status.error');
  assert.match(await p.locator('#status').textContent(), /16 KiB/);
  await click('remove');
  assert.ok(await p.locator('#status').isHidden());
  assert.ok(await p.locator('#citation').evaluate(el => !el.files.length && el === document.activeElement));
  await click('check');
  await p.waitForSelector('tbody');
  await p.fill('#start','1037');
  await expect('table',0);
  await p.fill('#end','1200');
  await click('apply');
  await p.waitForSelector('tbody');
  assert.match(await p.locator('tbody').textContent(), /163\s*\/\s*163/);
  await p.keyboard.press('Tab');
  await decision(/163 \/ 163/);
  await verifyDraft(expected);
  await p.fill('#end','1400');
  await click('apply');
  await p.waitForSelector('#status.error');
  await expect('table',0);
  await p.fill('#end','1200');
  await click('apply');
  await set('fresh','current.json');
  await expect('table',0);
  await expect('#digests dd',0);
  assert.equal(await p.locator('#request').textContent(),'');
  assert.ok(await p.locator('#handoff').isHidden());
  await click('check');
  await p.waitForSelector('tbody');
  assert.match(await p.locator('tbody').textContent(), /1,199\s*\/\s*1,346/);
  await set('old','current.json');
  await click('check');
  await p.waitForSelector('.warning');
  assert.match(await p.locator('#status').textContent(), /same receipt|同一份回执/);
  await p.setInputFiles('#fresh',{ name: 'other.json', mimeType: 'application/json',
    buffer: Buffer.concat([readFileSync(file('current.json')),Buffer.from(' ')]) });
  await click('check');
  await p.waitForSelector('.warning');
  assert.match(await p.locator('#status').textContent(), /share a receipt ID|回执编号相同/);
  const tagged = async (id, path) => {
    const note = JSON.parse(readFileSync(file(path)));
    note.pack.reference = 'example/worksheet@1.0.0';
    await p.setInputFiles('#' + id, { name: 'tagged.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(note)) });
  };
  await tagged('fresh', 'retest.json');
  await click('check');
  await p.waitForSelector('#status.error');
  assert.match(await p.locator('#status').textContent(), /publisher reference|发布者版本标识/);
  await expect('table',0);
  assert.ok(await p.locator('#handoff').isHidden());
  assert.equal(await p.locator('#request').textContent(),'');
  await tagged('old', '../receipt-spots.json');
  await click('check');
  await p.waitForSelector('tbody');
  await p.click('#handoff summary');
  await p.waitForSelector('#publisher');
  assert.match(await p.locator('#publisher').innerText(), /publisher and version|发布者和版本/);
  assert.ok(!(await p.locator('body').innerText()).includes('example/worksheet'));
  await overflow();
  await p.setInputFiles('#fresh',{ name: 'test.json', mimeType: 'application/json', buffer: Buffer.from('private placeholder') });
  await click('check');
  await p.waitForSelector('#status.error');
  assert.ok(!(await p.locator('body').innerText()).includes('private placeholder'));
  await expect('table',0);
  await click('clear');
  assert.equal(await p.locator('#check').isDisabled(), true);
  await click('example');
  await p.waitForSelector('.cards');
  await expect('.chosen',2);
  // Hold two real worker replies to exercise a slow check while files change.
  await p.evaluate(() => {
    window.replies = [];
    window.started = 0;
    window.Worker = class extends Worker {
      constructor(url) {
        super(url);
        window.started++;
        this.addEventListener('message', e => {
          e.stopImmediatePropagation();
          window.replies.push(() => this.onmessage(e));
        });
      }
    };
  });
  await click('local');
  await set('image','../files.v5');
  await set('old','../receipt-spots.json');
  await set('fresh','retest.json');
  await click('check');
  await p.waitForFunction(() => window.replies.length === 1);
  await set('fresh','current.json');
  await click('check');
  await click('check');
  const release = () => p.evaluate(() => window.replies.shift()());
  assert.equal(await p.evaluate(() => window.started), 1);
  await release();
  await p.waitForFunction(() => window.replies.length === 1);
  assert.equal(await p.evaluate(() => window.started), 2);
  await expect('table',0);
  await expect('#digests dd',0);
  assert.equal(await p.locator('#request').textContent(),'');
  assert.ok(await p.locator('#handoff').isHidden());
  await release();
  await p.waitForSelector('tbody');
  assert.match(await p.locator('tbody').textContent(), /1,199\s*\/\s*1,346/);
  await click('check');
  await p.waitForFunction(() => window.replies.length === 1);
  await click('clear');
  await release();
  await expect('table',0);
  assert.ok(await p.locator('#status').isHidden());
  assert.ok(await p.locator('#handoff').isHidden());
  assert.equal(await p.locator('#notice').textContent(),'');
  assert.deepEqual(errors,[]);
  await ctx.close();
  console.log(browser.browserType().name(), browser.version(), width, locale, 'passed');
}

(async () => {
  const browser = process.env.SHEET_BROWSER === 'firefox'
    ? await firefox.launch({ headless: true })
    : await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    for (const [width, locale] of [[1280,'en-US'], [360,'zh-CN']]) await testPage(browser,width,locale);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
