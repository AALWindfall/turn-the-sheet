// SPDX-License-Identifier: Apache-2.0
// Optional browser test. Install Playwright in a separate tools directory
// and make it available on NODE_PATH. No server or network is needed.
const { chromium, firefox } = require('playwright');
const assert = require('node:assert/strict');
const { readFileSync, mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const sha = data => createHash('sha256').update(data).digest('hex');
const source = join(__dirname, '..', 'Start.html');
const html = readFileSync(source, 'utf8');
const json = id => JSON.parse(html.split('id="' + id + '" type="application/json">')[1].split('</script>')[0]);
const rows = json('receipt-set');
const payload = json('payload');
assert.equal(rows.length, 61);
assert.equal(new Set(rows.map(row => row.id)).size, rows.length);

async function inspect(page) {
  const q = selector => page.locator(selector);
  const target = rows.find(row => row.group === 'python' && row.printed && row.hits === 0);
  await page.goto(pathToFileURL(source).href + '#example-en');
  await q('#records details[data-id="' + target.id + '"][open]').waitFor();
  assert.equal(await q('#tracking').getAttribute('data-phase'), 'idle');
  await page.waitForFunction(() => !!document.querySelector('.raw')?.textContent);
  assert.equal(await q('.raw').textContent(), target.raw);
  assert.ok(await q('[data-download="result"]').isHidden());
  await q('#run').press('Enter');
  await q('#tracking[data-phase="passed"]').waitFor();
  assert.equal(await q('#passed-count').textContent(), '61');
  assert.equal(await q('#failed-count').textContent(), '0');
  assert.equal(await q('.raw').textContent(), target.raw);

  async function save(which, file) {
    const [d] = await Promise.all([page.waitForEvent('download'), q('[data-download="' + which + '"]').click()]);
    assert.equal(d.suggestedFilename(), file);
    const bytes = readFileSync(await d.path());
    await d.delete();
    return bytes;
  }
  assert.equal(sha(await save('receipt', target.id + '.json')), target.digest);
  assert.deepEqual(await save('image', 'windows.v5'), readFileSync(join(__dirname, '..', target.image)));
  const { verify, cite } = JSON.parse(await save('result', target.id + '.result.json'));
  assert.equal(verify.receiptId, target.id);
  assert.equal(verify.ok, true);
  assert.equal(cite.bundleSha256, 'sha256-' + target.digest);
  const paired = rows.find(r => r.group === 'python' && r.key === 'windows-first/main/support-policy.receipt.json');
  await q('.counterpart').press('Enter');
  await q('#records details[data-id="' + paired.id + '"][open]').waitFor();
  assert.equal(paired.printed, false);
  assert.equal(paired.hits, 1);
  await q('.counterpart').press('Enter');
  await q('#records details[data-id="' + target.id + '"][open]').waitFor();
  await q('#lang-zh').press('Enter');
  assert.equal(await q('#passed-count').textContent(), '61');
  assert.equal(await q('#find-record').inputValue(), target.id);
  await q('#run').press('Enter');
  await q('#tracking[data-phase="passed"]').waitFor();
  assert.equal(await q('#done-count').textContent(), '61');
  // Collect the actual, non-precomputed results displayed by the worker.
  const proofs = [];
  await q('#reset-records').click();
  for (;;) {
    for (const row of await q('#records > details').all()) {
      const id = await row.getAttribute('data-id');
      if (!await row.evaluate(el => el.open)) await row.locator(':scope > summary').press('Enter');
      await row.locator('.proof > summary').press('Enter');
      await page.waitForFunction(key => !!document.querySelector('[data-id="' + key + '"] .proof pre')?.textContent, id);
      proofs.push({ id, ...JSON.parse(await row.locator('.proof pre').textContent()) });
    }
    if (await q('#next-records').isDisabled()) break;
    await q('#next-records').press('Enter');
  }
  assert.equal(proofs.length, 61);
  proofs.sort((a, b) => a.id < b.id ? -1 : 1);
  const normalized = JSON.stringify(proofs, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
  // Independently recorded using the unbundled CLI on each original export.
  assert.equal(sha(normalized), '542de72c7055946d40db4b7ec0898c45eb93c810b67db9d74c3e08ed7724b1eb');
}

async function negative(page, temp) {
  // Use a different *valid* image in place of the refund policy.
  // Only its 12 receipts should fail. Retrying must not double the counts.
  const wrong = { ...payload, 'support-policy': payload.skills };
  const file = join(temp, 'wrong-image.html');
  const match = /(<script id="payload" type="application\/json">)(.*?)(<\/script>)/s;
  writeFileSync(file, html.replace(match, (_, a, b, c) => a + JSON.stringify(wrong) + c), { flag: 'wx' });
  await page.goto(pathToFileURL(file).href + '#replay-en');
  for (let i = 0; i < 2; ++i) {
    await page.locator('#run').click();
    await page.locator('#tracking[data-phase="failed"]').waitFor();
    assert.equal(await page.textContent('#passed-count'), '49');
    assert.equal(await page.textContent('#failed-count'), '12');
    const id = rows.find(r => r.source === 'support-policy').id;
    await page.fill('#find-record', id);
    const failed = page.locator('#records details[data-state="failed"]');
    await failed.locator('summary').first().click();
    assert.ok(await failed.locator('[data-download="result"]').isHidden());
  }
}

async function damaged(page, temp) {
  const cases = [
    ['base64', 'payload', JSON.stringify({ ...payload, 'support-policy': '!broken' })],
    ['image-list', 'payload', '{'],
    ['receipt-list', 'receipt-set', '['],
    ['missing', 'receipt-set', JSON.stringify(rows.slice(1))],
    ['duplicate', 'receipt-set', JSON.stringify([rows[1], ...rows.slice(1)])],
  ];
  for (const [label, id, value] of cases) {
    const file = join(temp, label + '.html');
    const opening = '<script id="' + id + '" type="application/json">';
    const start = html.indexOf(opening) + opening.length;
    const end = html.indexOf('</script>', start);
    assert.ok(start >= opening.length && end > start);
    writeFileSync(file, html.slice(0, start) + value + html.slice(end), { flag: 'wx' });
    await page.goto(pathToFileURL(file).href + '#replay-en');
    if (label === 'base64') {
      await page.locator('#run').click();
      await page.locator('#tracking[data-phase="failed"]').waitFor();
      assert.equal(await page.textContent('#failed-count'), '12');
      assert.equal(await page.textContent('#passed-count'), '49');
      await page.fill('#find-record', rows.find(r => r.source === 'support-policy').id);
      const failed = page.locator('#records details[data-state="failed"]');
      await failed.locator('summary').first().click();
      await failed.locator('[data-download="image"]').click();
      assert.match(await failed.locator('.download-error').textContent(), /could not/i);
      continue;
    }
    assert.ok(await page.isDisabled('#run'));
    assert.ok(await page.isDisabled('#jump-records'));
    assert.ok(await page.isHidden('#check'));
    assert.ok(await page.isVisible('#archive-error'));
    assert.match(await page.textContent('#archive-error'), /download/i);
    await page.locator('#lang-zh').click();
    assert.match(await page.textContent('#archive-error'), /重新下载/);
    assert.equal(await page.getAttribute('#quotation', 'href'), 'Quote-check.html#python-zh');
  }
}

async function hosted(context) {
  const page = await context.newPage();
  const url = 'https://static.invalid/class/files/Start.html';
  // Fulfill locally. A static copy may be anywhere below the server root.
  await page.route(url, route => route.fulfill({ contentType: 'text/html', body: html }));
  await page.goto(url + '#en');
  assert.equal(await page.getAttribute('#quotation', 'href'), 'Quote-check.html#python-en');
  assert.equal(await page.getAttribute('#classroom', 'href'), 'Receipt-map.html#worksheet-en');
  assert.equal(await page.getAttribute('[data-slug="brace"]', 'href'), 'receiver/Check-the-rule.html');
  await page.close();
}

async function main() {
  const browser = process.env.SHEET_BROWSER === 'firefox'
    ? await firefox.launch({ headless: true })
    : await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
  const temp = mkdtempSync(join(tmpdir(), 'guide-check-'));
  try {
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block', acceptDownloads: true,
      viewport: { width: 360, height: 760 }, locale: 'zh-CN' });
    const errors = [];
    await context.route(/^https?:/, route => { errors.push('Unexpected network request'); return route.abort(); });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(20000);
    await inspect(page);
    await negative(page, temp);
    await damaged(page, temp);
    // Firefox rejects HTTP navigation in offline mode before route handlers
    // run. Keep the context's deny-all route and serve this one page in memory.
    await context.setOffline(false);
    await hosted(context);
    assert.deepEqual(errors, []);
    console.log('61 checked twice. Replacing one image rejected exactly its 12 receipts on both runs.');
    console.log('Static subdirectory links, broken image and four broken archive controls passed.');
  } finally {
    await browser.close();
    rmSync(temp, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
