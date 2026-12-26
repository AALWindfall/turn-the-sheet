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
  assert.ok(!(await fresh.isVisible('#inspectPair')));
  const result = JSON.parse(await download(fresh, '#saveSpots'));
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
    'Offline handoff passed. Keyboard response, language switch, new owner session, stale reply, wrong location and edited report checked.'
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
