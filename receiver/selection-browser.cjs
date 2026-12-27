// SPDX-License-Identifier: Apache-2.0
// Optional offline browser checks. Set up Playwright as for browser.cjs.
const {chromium, firefox} = require('playwright');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {pathToFileURL} = require('node:url');

async function exercise(browser, width, locale) {
  const context = await browser.newContext({ offline: true, acceptDownloads: true,
    locale, viewport: { width, height: 900 } });
  const p = await context.newPage();
  p.setDefaultTimeout(7000);
  const failures = [], file = name => join(__dirname, name);
  const url = pathToFileURL(file('Select-a-passage.html')).href;
  p.on('pageerror', error => failures.push(error.message));
  p.on('request', req => {
    if (req.url() !== url && !req.url().startsWith('blob:')) failures.push('network');
  });
  const at = id => p.locator('#' + id);
  const click = id => at(id).click();
  const set = (id, name) => at(id).setInputFiles(file(name));
  const fit = async () => assert.ok(await p.evaluate(() =>
    document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  async function result(amount, start, end) {
    await at('answer').waitFor({ state: 'visible' });
    assert.equal(await at('amount').textContent(), amount);
    const heading = at('readback');
    const spoken = await at('summaryText').textContent();
    const [received, size] = amount.split(' / ').map(Number);
    const zh = (await p.locator('html').getAttribute('lang')).startsWith('zh');
    assert.ok(spoken.includes(zh ? '共 ' + size + ' 字节，已收 ' + received + ' 字节' :
      received + ' of ' + size + (size === 1 ? ' byte received' : ' bytes received')));
    const missing = size - received;
    if (missing) assert.ok(spoken.includes(zh ? '还缺 ' + missing + ' 字节' : 'Missing ' + missing + ' byte'));
    else assert.ok(spoken.includes(zh ? '已收齐' : 'Covered'));
    const example = await at('piece').isVisible();
    assert.ok(spoken.includes(example ? (start === 51 ? 'A17' : 'A91') : '[' + start + ', ' + end + ')'));
    assert.equal(await p.getByRole('heading', { name: spoken, exact: true }).count(), 1);
    assert.equal(await heading.getAttribute('tabindex'), '0');
    const before = at(example ? 'full' : 'hideText');
    await before.focus();
    await p.keyboard.press('Tab');
    assert.ok(await heading.evaluate(el => document.activeElement === el));
    await p.keyboard.press('Shift+Tab');
    assert.ok(await before.evaluate(el => document.activeElement === el));
    const draft = JSON.parse(await at('payload').textContent());
    assert.equal(draft.need.length, 1);
    assert.deepEqual([draft.need[0].start, draft.need[0].end], [start,end]);
    assert.equal(draft.bundleSha256, JSON.parse(readFileSync(file('dispatch.cite.json'))).bundleSha256);
    await fit();
  }
  await p.goto(url);
  await result('0 / 30', 165, 195);
  for (const cap of ['short','full','first']) {
    await click(cap);
    await result(({ first: 0, short: 27, full: 30 })[cap] + ' / 30',165,195);
    await click('am');
    await result('30 / 30',51,81);
    await click('pm');
    await result(({ first: 0, short: 27, full: 30 })[cap] + ' / 30',165,195);
  }
  await click('lang');
  await result('0 / 30',165,195);
  await click('short');
  await result('27 / 30',165,195);
  assert.equal(await at('snippet').textContent(), '封签完好，准予移交');
  assert.ok(await at('gap').isVisible());
  await click('try');
  await at('text').waitFor({ state:'visible' });
  assert.ok(await at('text').evaluate(el => {
    const rect = el.getBoundingClientRect();
    return el === document.activeElement && rect.top < innerHeight && rect.bottom > 0;
  }));
  assert.deepEqual(await at('text').evaluate(el=>[el.selectionStart, el.selectionEnd]), [87,97]);
  await at('measure').press('Enter');
  await result('27 / 30',165,195);
  assert.ok(await at('piece').isHidden());
  await click('demo');
  await result('0 / 30',165,195);
  assert.doesNotMatch(await at('snippet').textContent(), /移交/);
  await p.evaluate(() => {
    document.getElementById('try').click();
    document.getElementById('lang').focus();
  });
  await at('text').waitFor({ state: 'visible' });
  assert.ok(await at('lang').evaluate(el => el === document.activeElement));
  await click('demo');
  await result('0 / 30',165,195);
  await click('mine');
  await click('load');
  await at('reveal').waitFor({ state: 'visible' });
  assert.equal(await at('text').inputValue(), '');
  assert.equal(await at('entry').inputValue(), '2');
  await click('reveal');
  await at('text').waitFor({ state: 'visible' });
  assert.ok(await at('text').evaluate(el => el !== document.activeElement));
  const text = await at('text').inputValue(), sentence = '封签完好，准予移交。';
  assert.equal(text.indexOf(sentence),34);
  assert.equal(text.lastIndexOf(sentence),87);
  const select = (a,b) => at('text').evaluate((el,[i,j]) => {
    el.focus(); el.setSelectionRange(i,j); el.dispatchEvent(new Event('select'));
  }, [a,b]);
  await select(34,44);
  await at('measure').press('Enter');
  await result('30 / 30',51,81);
  await at('text').focus();
  await p.keyboard.press('ArrowLeft');
  assert.deepEqual(await at('text').evaluate(el=>[el.selectionStart, el.selectionEnd]), [34, 34]);
  await at('draft').waitFor({ state: 'hidden' });
  assert.equal(await at('summaryText').textContent(), '');
  await select(87,87);
  await p.keyboard.down('Shift');
  for (let i=0; i<10; i++) await p.keyboard.press('ArrowRight');
  await p.keyboard.up('Shift');
  await p.keyboard.press('Backspace');
  await p.keyboard.press('b');
  assert.equal(await at('text').inputValue(),text);
  assert.deepEqual(await at('text').evaluate(el=>[el.selectionStart, el.selectionEnd]), [87, 97]);
  assert.ok(await at('draft').isHidden());
  await at('measure').press('Enter');
  await result('0 / 30',165,195);
  await p.locator('#draft summary').click();
  const download = p.waitForEvent('download');
  await click('save');
  const saved = await download;
  assert.equal(saved.suggestedFilename(), 'check.json');
  const draft = JSON.parse(readFileSync(await saved.path()));
  assert.deepEqual(draft.need.map(r => [r.start,r.end]), [[165,195]]);
  assert.doesNotMatch(JSON.stringify(draft), /A17|A91|封签/);
  await at('text').evaluate(el=>{el.value = 'edited';});
  await at('measure').press('Enter');
  assert.equal(await at('text').inputValue(), '');
  assert.ok(await at('draft').isHidden() && await at('editor').isHidden());
  await click('reveal');
  await at('text').waitFor({ state: 'visible' });
  assert.equal(await at('text').inputValue(), text);
  await at('entry').selectOption('1');
  assert.equal(await at('text').inputValue(), '');
  assert.ok(await at('answer').isHidden() && await at('draft').isHidden());
  await click('clear');
  for (const [id, name] of [['image','dispatch.v5'],['old','dispatch-first.json'],
    ['fresh','dispatch-full.json'],['citation','dispatch.cite.json']]) await set(id, name);
  await click('verify');
  await p.waitForSelector('#live.error');
  assert.ok(await at('desk').isHidden());
  await click('remove');
  await click('verify');
  await at('entry').selectOption('2');
  await click('reveal');
  await at('text').waitFor({ state: 'visible' });
  assert.equal(Buffer.byteLength((await at('text').inputValue()).replaceAll('\n','\r\n')), 81);
  assert.doesNotMatch(await at('text').inputValue(), /A91/);
  await set('fresh','dispatch-short.json');
  assert.equal(await at('text').inputValue(), '');
  assert.ok(await at('proof').isHidden());
  await click('clear');
  assert.equal(await at('payload').textContent(), '');
  await fit();
  assert.deepEqual(failures, []);
  await context.close();
  console.log(browser.browserType().name(), width, locale, 'passed');
}
(async () => {
  const browser = process.env.SHEET_BROWSER === 'firefox'
    ? await firefox.launch({ headless: true })
    : await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    await exercise(browser, 1280, 'en-US');
    await exercise(browser, 360, 'zh-CN');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
