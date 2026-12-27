// SPDX-License-Identifier: Apache-2.0
// Optional real-browser checks. Requires Playwright and its chosen browser.
// Only synthetic data is selected. Block every request except this local file.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, firefox } = require('playwright');

const url = pathToFileURL(join(__dirname, 'Search-lab.html')).href;
const sha = (b) => createHash('sha256').update(b).digest('hex');
const file = (name, buffer) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(buffer) });
const browserName = process.env.SHEET_BROWSER || 'chromium';
assert.ok(['chromium', 'firefox'].includes(browserName));

async function checks(browser) {
  const { createKnowledgeImageV5 } = await import('@knolo/core');
  const policy = JSON.parse(readFileSync(join(__dirname, 'policy.json')));
  const pack = (text, rules = policy) => createKnowledgeImageV5({
    policy: rules, objects: [{ kind: 'chunk', meta: { source: 'sample' }, bytes: Buffer.from(text) }],
  }).bytes;
  const context = await browser.newContext({
    locale: 'en-US', serviceWorkers: 'block', viewport: { width: 1280, height: 720 },
  });
  const extra = [], errors = [];
  await context.route('**/*', (route) => {
    const r = route.request();
    if (r.url() === url && r.method() === 'GET' && r.resourceType() === 'document') return route.continue();
    extra.push(r.resourceType());
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.name));
  page.setDefaultTimeout(30000);
  const find = (s) => page.locator(s);
  async function go(button = '#run') {
    await find(button).click();
    await find('#stop').waitFor({ state: 'hidden' });
    assert.equal(await find('#error').textContent(), '');
  }
  async function refuse(pattern) {
    await find('#run').click();
    await find('#error').waitFor();
    const msg = await find('#error').textContent();
    assert.match(msg, pattern);
    assert.doesNotMatch(msg, /PRIVATE|CONFIDENTIAL|annual|\.v5\b.*not_found/i);
    assert.equal(await find('.export').count(), 0);
  }
  async function choose(text, rules = policy) {
    await find('#image').setInputFiles(file('sample.v5', pack(text, rules)));
    await find('#policy').setInputFiles(file('sample.json', JSON.stringify(rules)));
  }
  const save = async (target) => {
    const [download] = await Promise.all([page.waitForEvent('download'), find(target).click()]);
    assert.equal(await download.failure(), null);
    return readFileSync(await download.path());
  };
  const openEditor = async () => {
    if (!await find('#editor').evaluate((e) => e.open)) await find('#editTitle').click();
  };
  await page.goto(url);
  await find('#outhead').waitFor();
  const run = await find('#run').boundingBox();
  assert.ok(run && run.y + run.height <= 720);
  await find('#inspect').focus();
  await page.keyboard.press('Enter');
  await find('#answer .export code').waitFor();
  const plan = await save('#answer .export button');
  assert.equal(sha(plan), await find('#answer .export code').textContent());
  assert.equal(JSON.parse(plan).cases[0].query, 'CRLF fixtures?');
  await go();
  assert.equal(await find('.score b').allTextContents().then((v) => v.join(',')), '2 / 3,2 / 3');
  assert.match(await find('.row').first().locator(':scope > summary').textContent(), /0\/313 B/);
  const original = await save('.export .actions button');
  assert.equal(original.readUInt32LE(0), 0x04034b50);
  assert.ok(original.includes(plan));
  for (const name of ['LICENSE', 'NOTICE']) assert.ok(original.includes(readFileSync(join(__dirname, name))));
  await go('.result-line button');
  assert.equal(await find('.score b').last().textContent(), '3 / 3');
  assert.match(await find('.row').first().locator(':scope > summary').textContent(), /#2 · 313\/313 B/);
  await find('#cap').fill('312');
  assert.equal(await find('.export').count(), 0);
  await go();
  assert.match(await find('.row').first().locator(':scope > summary').textContent(), /312\/313 B/);

  await find('#pair').click();
  assert.equal(await find('#strict').isChecked(), true);
  await go();
  assert.deepEqual(await find('.scoped b').allTextContents(), ['1 / 3', '3 / 3']);
  assert.equal(await find('.hit-strip .target b').textContent(), '#4');
  assert.equal(await find('.hit-strip .seen').count(), 2);
  assert.equal(await find('.scopelog > li').count(), 3);
  assert.match(await find('.scopelog > li').last().textContent(), /Windows 2 · worksheet 0/);
  assert.match(await find('.export').textContent(), /--only slate/);
  const target = await find('.export > code').textContent();
  assert.match(target, /^[a-f0-9]{64}$/);
  assert.notEqual(target, await find('.upgrade-digest').textContent());
  const evidence = await save('.export .actions button');
  assert.ok(evidence.includes(Buffer.from('scope/visible-3-1.json')));
  assert.ok(evidence.includes(Buffer.from('Both packs = 1/3 HOLD')));
  await go('.focus-case button');
  assert.deepEqual(await find('.scoped b').allTextContents(), ['2 / 3', '3 / 3']);
  assert.equal(await find('.hit-strip .target b').textContent(), '#4');
  await find('#taskSwitch').click();
  assert.equal(await find('.export').count(), 0);
  await go();
  assert.match(await find('.scopelog > li').last().textContent(), /Windows 0 · worksheet 1/);
  await go('.focus-case button');
  assert.deepEqual(await find('.scoped b').allTextContents(), ['3 / 3', '3 / 3']);

  await find('#local').click();
  const passage = '封签完好。';
  await choose('CONFIDENTIAL 🗂\r\nA\r\n' + passage + '\r\nB\r\n' + passage);
  await find('#query-0').fill('CONFIDENTIAL');
  await find('#quote-0-0').fill(passage);
  await refuse(/more than once/);
  await find('#q-0 summary').click();
  await find('#prefix-0-0').fill('B\n');
  await refuse(/No exact match/);
  await find('#crlf-0-0').check();
  await go('#runEdits');
  assert.equal(await find('.score b').last().textContent(), '1 / 1');
  const local = await save('.export .actions button');
  assert.ok(!local.includes(Buffer.from('CONFIDENTIAL 🗂')));
  // Read only the central-directory names of this test's own download.
  const index = local.readUInt32LE(local.length - 6);
  const names = [];
  for (let i = index; i < local.length - 22;) {
    assert.equal(local.readUInt32LE(i), 0x02014b50);
    const length = local.readUInt16LE(i + 28);
    names.push(local.subarray(i + 46, i + 46 + length).toString('ascii'));
    i += 46 + length;
  }
  assert.deepEqual(names.sort(), [
    'README.txt', 'plan.json', 'questions.json', 'run/after-1-1.json', 'run/after-2-1.json',
    'run/before-1-1.json', 'run/before-2-1.json', 'run/report.json',
  ]);
  await find('.row > summary').click();
  assert.equal(await find('.snippet').count(), 0);
  assert.equal(await find('.trace').getByText('CONFIDENTIAL 🗂').count(), 0);

  await openEditor();
  await find('#rank-0-0').fill('9');
  await find('#empty-0').check();
  await find('#query-0').fill('14');
  await refuse(/No searchable terms/);
  await find('#query-0').fill('quokka');
  await go();
  assert.equal(await find('.score b').last().textContent(), '1 / 1');
  const limited = { ...policy, rules: policy.rules.filter((r) => r.action === 'query') };
  await choose('annual', limited);
  await refuse(/query and read/);

  await find('#reset').click();
  const long = 'annual ' + 'x'.repeat(4493);
  await choose(long);
  await find('#query-0').fill('annual');
  await find('#quote-0-0').fill(long);
  await find('#cap').fill('4096');
  await go();
  assert.match(await find('.row > summary').textContent(), /4096\/4500 B/);
  await find('#sheet').click();
  await find('#language').click();
  await page.setViewportSize({ width: 320, height: 760 });
  await find('#cap').fill('1199');
  await find('#strict').check();
  await go();
  assert.match(await find('.row').first().locator(':scope > summary').textContent(), /162\/163 B/);
  assert.equal(await find('html').getAttribute('lang'), 'zh-Hans');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await find('#run').click();
  await find('#stop').click();
  assert.equal(await find('.export').count(), 0);
  assert.deepEqual(extra, []);
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const browser = browserName === 'firefox' ? await firefox.launch({ headless: true }) :
    await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    await checks(browser);
    console.log(browserName, browser.version(), 'local search lab OK');
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
