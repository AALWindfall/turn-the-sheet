// SPDX-License-Identifier: Apache-2.0
// Two isolated, offline contexts. The observer gets just the download.
// Optional argument: a new folder for synthetic test outputs.
const { chromium, firefox } = require('playwright');
const { pathToFileURL } = require('node:url');
const { join, resolve } = require('node:path');
const { tmpdir } = require('node:os');
const { writeFileSync, mkdirSync, mkdtempSync, rmSync } = require('node:fs');
const assert = require('node:assert/strict');

async function download(page, selector) {
  const event = page.waitForEvent('download');
  await page.click(selector);
  const chunks = [];
  for await (const chunk of await (await event).createReadStream()) chunks.push(chunk);
  return Buffer.concat(chunks);
}
const transfer = async (page, selector, data) =>
  page.setInputFiles(selector, {
    name: 'packet.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  });
async function inspect(browser, tmp) {
  const errors = [];
  const open = async (url, locale, viewport) => {
    const context = await browser.newContext({ offline: true, locale, viewport, acceptDownloads: true });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => {
      if (r.url() !== url && !r.url().startsWith('blob:')) errors.push('Unexpected request');
    });
    await page.goto(url);
    return page;
  };
  const mainURL = pathToFileURL(join(__dirname, 'Turn-the-Sheet.html')).href;
  const owner = await open(mainURL, 'en-US', { width: 1280, height: 960 });
  await owner.focus('#openSpots');
  await owner.keyboard.press('Enter');
  const first = JSON.parse(await download(owner, '#savePending'));
  const sheet = await download(owner, '#getQuestion');
  const name = join(tmp, 'question.html');
  writeFileSync(name, sheet);
  writeFileSync(join(tmp, 'private.json'), JSON.stringify(first, null, 2) + '\n');
  const source = sheet.toString('utf8');
  for (const secret of [
    first.input.back,
    first.input.front,
    first.references.primary.objectId,
    first.references.drift.bundleSha256,
    'reconstructedFront',
    'stateRoot',
    'punch+punch',
    'independent-crosscheck',
  ])
    assert.ok(!source.includes(secret), secret);
  assert.match(source, /[0-9a-f]{32}/);
  assert.ok(source.includes(first.question.id));
  const peer = await open(pathToFileURL(name).href, 'zh-CN', { width: 390, height: 844 });
  assert.ok(await peer.isDisabled('#return'));
  for (const width of [320, 390, 720, 1024]) {
    await peer.setViewportSize({ width, height: 800 });
    assert.ok(await peer.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  const names = await peer.locator('legend').allTextContents();
  assert.equal(names.length, 6);
  assert.match(names[0], /Cell 1 · Site 1/);
  await peer.click('#language');
  assert.match(await peer.innerText('#intro'), /空方/);
  const focus = () => peer.evaluate(() => document.activeElement.id);
  await peer.focus('#print');
  await peer.keyboard.press('Tab');
  assert.equal(await focus(), 'tabChoices');
  assert.ok(!(await peer.isChecked('#tabChoices')));
  // Physical order on the page: C1/S1, C1/S4, C2/S4, C2/S5, C3/S5, C4/S1.
  // Simulate a reader one cell too far right: clear, clear, clear, dent, clear, dent.
  for (const [i, dent] of [
    [0, 0],
    [4, 0],
    [5, 0],
    [2, 1],
    [3, 0],
    [1, 1],
  ]) {
    await peer.keyboard.press('Tab');
    assert.equal(await focus(), 's' + i + '-1');
    await peer.keyboard.press(dent ? 'Space' : 'ArrowRight');
    assert.equal(await focus(), 's' + i + '-' + dent);
  }
  assert.ok(await peer.isEnabled('#return'));
  await peer.click('#language');
  assert.ok(await peer.isEnabled('#return'));
  const reply = JSON.parse(await download(peer, '#return'));
  assert.equal(reply.marks, '011000');
  assert.deepEqual(Object.keys(reply).sort(), ['dots', 'format', 'guards', 'id', 'marks', 'pairs', 'width']);
  assert.equal(reply.id, first.question.id);
  // Screen readers can use the arrow keys for browsing. Test this path with
  // Tab and Space alone from the first focusable element in a new session.
  const keys = await open(pathToFileURL(name).href, 'en-US', { width: 320, height: 720 });
  const tab = async (id) => {
    await keys.keyboard.press('Tab');
    assert.equal(await keys.evaluate(() => document.activeElement.id), id);
  };
  const space = () => keys.keyboard.press('Space');
  await tab('language');
  await tab('print');
  await tab('tabChoices');
  await space();
  assert.equal(await keys.locator('#rows button[aria-pressed]').count(), 18);
  assert.ok(await keys.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  for (const [i, answer] of [[0, '0'], [4, '0'], [5, '0'], [2, '1'], [3, '0'], [1, '1']]) {
    for (const v of ['1', '0', 'x']) {
      const id = 's' + i + '-' + v;
      await tab(id);
      if (v !== answer) continue;
      await space();
      assert.equal(await keys.getAttribute('#' + id, 'aria-pressed'), 'true');
      assert.ok(await keys.isDisabled('#return') === (i !== 1));
    }
  }
  await tab('return');
  const keyDownload = keys.waitForEvent('download');
  await space();
  const streams = [];
  for await (const part of await (await keyDownload).createReadStream()) streams.push(part);
  assert.deepEqual(JSON.parse(Buffer.concat(streams).toString('utf8')), reply);
  await keys.click('#s0-x');
  assert.equal(await keys.getAttribute('#s0-0', 'aria-pressed'), 'false');
  assert.equal(await keys.locator('#rows button[aria-pressed=true]').count(), 6);
  assert.equal(JSON.parse(await download(keys, '#return')).marks, '?11000');
  await keys.click('#s0-x');
  assert.ok(await keys.isDisabled('#return'));
  await keys.click('#language');
  assert.ok(await keys.isChecked('#tabChoices'));
  assert.equal(await keys.locator('#rows button[aria-pressed=true]').count(), 5);
  assert.equal(await keys.innerText('#s0-0'), '无凹点');
  await keys.click('#s0-0');
  await keys.uncheck('#tabChoices');
  assert.ok(await keys.isChecked('#s0-0'));
  assert.deepEqual(JSON.parse(await download(keys, '#return')), reply);
  await keys.check('#tabChoices');
  await keys.emulateMedia({ media: 'print' });
  assert.ok(!(await keys.isVisible('#tabChoices')));
  assert.equal(await keys.locator('#rows button:visible').count(), 18);
  await keys.context().close();
  // The private form uses the same controls. Toggling input style must
  // preserve partial work without adding anything to the shared question.
  await owner.check('#s0-0');
  await owner.check('#tabChoices');
  assert.equal(await owner.getAttribute('#s0-0', 'aria-pressed'), 'true');
  await owner.click('#s0-0');
  for (const [i, v] of [...'011000'].entries()) {
    assert.ok(await owner.isDisabled('#checkPair'));
    await owner.click('#s' + i + '-' + v);
  }
  assert.ok(await owner.isEnabled('#checkPair'));
  assert.deepEqual(await download(owner, '#getQuestion'), sheet);
  await owner.click('#checkPair');
  assert.equal(await owner.locator('#tabChoices').count(), 0);
  const direct = JSON.parse(await download(owner, '#saveSpots'));
  assert.deepEqual(direct.reply, reply);
  writeFileSync(join(tmp, 'reply.json'), JSON.stringify(reply, null, 2) + '\n');
  if (process.argv[2]) {
    await peer.screenshot({ path: join(tmp, 'observer.png'), fullPage: true });
    if (browser.browserType().name() === 'chromium')
      await peer.pdf({
        path: join(tmp, 'printed.pdf'),
        format: 'A4',
        margin: { top: '15mm', bottom: '15mm', left: '15mm', right: '15mm' },
      });
  }
  await owner.keyboard.press('Escape');
  await owner.click('#case1');
  await owner.click('#case0');
  await owner.click('#openSpots');
  const next = JSON.parse(await download(owner, '#savePending'));
  assert.notEqual(next.question.id, reply.id);
  await transfer(owner, '#replyFile', reply);
  await owner.waitForSelector('#replyError:not(:empty)');
  assert.ok(await owner.isDisabled('#checkPair'));
  assert.ok(!(await owner.isVisible('#spotResult')));
  await owner.context().close();
  // Resume after closing the owner's browser.
  const fresh = await open(mainURL, 'en-US', { width: 1280, height: 960 });
  await transfer(fresh, '#record', first);
  await fresh.waitForSelector('#observation[open]');
  assert.match(await fresh.innerText('#spotInstructions'), new RegExp(first.question.id.slice(0, 8)));
  const wrong = structuredClone(reply);
  wrong.guards[0].site = 6;
  await transfer(fresh, '#replyFile', wrong);
  await fresh.waitForSelector('#replyError:not(:empty)');
  assert.ok(!(await fresh.isVisible('#spotResult')));
  await transfer(fresh, '#replyFile', reply);
  await fresh.waitForSelector('#spotResult');
  assert.match(await fresh.innerText('#spotSummary'), /cell 1 site 4/);
  assert.equal(await fresh.locator('#tabChoices').count(), 0);
  assert.ok(!(await fresh.isVisible('#inspectPair')));
  const result = JSON.parse(await download(fresh, '#saveSpots'));
  assert.deepEqual(direct, result);
  assert.equal(result.evaluation.comparison, null);
  assert.equal(result.evaluation.reason, 'guard');
  assert.deepEqual(result.evaluation.revisit, [{ cell: 1, site: 4 }]);
  writeFileSync(join(tmp, 'report.json'), JSON.stringify(result, null, 2) + '\n');
  await fresh.keyboard.press('Escape');
  await fresh.click('#case1');
  const edited = structuredClone(result);
  edited.evaluation.decision = 'scan';
  await transfer(fresh, '#record', edited);
  await fresh.waitForSelector('#restored.problem');
  assert.equal(await fresh.inputValue('#back'), '124 0 12 4');
  await transfer(fresh, '#record', result);
  await fresh.waitForSelector('#observation[open]');
  assert.match(await fresh.innerText('#spotSummary'), /cell 1 site 4/);
  await fresh.keyboard.press('Escape');
  assert.equal(await fresh.inputValue('#order'), 'unknown');
  assert.deepEqual(errors, []);
  console.log(
    'Offline handoff passed. Radio groups and Tab/Space buttons agreed across sessions and languages. Stale replies, wrong locations and edited reports were rejected.'
  );
}
(async () => {
  const folder = process.argv[2] ? resolve(process.argv[2]) : mkdtempSync(join(tmpdir(), 'sheet-test-'));
  if (process.argv[2]) mkdirSync(folder);
  const browser =
    process.env.SHEET_BROWSER === 'firefox'
      ? await firefox.launch({ headless: true })
      : await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    await inspect(browser, folder);
  } finally {
    await browser.close();
    if (!process.argv[2]) rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
