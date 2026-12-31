// SPDX-License-Identifier: Apache-2.0
// Optional Playwright checks. Only the example files in the local project
// are used. See README.md for browser selection and prerequisites.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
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

async function hostPairs(page, temp, sources) {
  const { readArchive } = await import(local('receipt-map/archive.mjs'));
  const digests = {
    python: '459b9fd4a2038c513079fcf9071a8ba590d7f0b60da15ece19fadf17bb24c718',
    js: '2f8effb3ce057dff339fc486788bb600ce4fb0ffe4496771ff0389dd4e665a21',
  };
  const take = async selector => {
    const [d] = await Promise.all([page.waitForEvent('download'), page.click(selector)]);
    const bytes = readFileSync(await d.path());
    const name = d.suggestedFilename();
    await d.delete();
    return { name, bytes };
  };
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(local('Quote-check.html') + '#python-zh');
  await page.reload();
  await page.waitForSelector('#demo');
  assert.equal(await page.getAttribute('html', 'lang'), 'zh-Hans');
  for (const [key, records] of Object.entries(sources)) {
    const { proposal, files } = records;
    const selector = '[data-host="' + key + '"]';
    if (key === 'js') await page.locator(selector).press('Enter');
    assert.equal(await page.getAttribute(selector, 'aria-pressed'), 'true');
    const number = proposal.slice(2);
    for (const lang of ['en', 'zh-Hans', 'en']) {
      if (await page.getAttribute('html', 'lang') !== lang) await page.click('#lang');
      assert.equal(await page.textContent('#proposal-id'), '#' + number);
      for (const part of ['#prcard-label', '#proposed-label', '#swap-copy', '#practice-paths']) {
        assert.ok((await page.textContent(part)).includes(number));
      }
      assert.ok((await page.getAttribute('nav .pr', 'href')).endsWith('/pull/' + number));
      const path = key === 'python' ? '/microsoft_agent_framework_python/' : '/openai_agents_js/';
      for (const ref of ['#host-original', '#host-proposed']) assert.ok((await page.getAttribute(ref, 'href')).includes(path));
      assert.equal(await page.textContent('#digest'), digests[key]);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.equal(sha((await take('#save')).bytes), digests[key]);
    for (const order of ['windows-first', 'policy-first', 'policy-only']) {
      await page.click('[data-case="' + order + '"]');
      // The edited control must never rewrite the original downloaded stdout.
      await page.click('#edit');
      assert.equal(await page.innerText('#sentence mark'), '14 days');
      for (const [card, build] of [['maincard', 'main'], ['prcard', proposal]]) {
        const { name, bytes } = await take('#' + card + ' .take-pair');
        assert.equal(name, 'sheet-pair-' + key + '-' + order + '-' + build + '.zip');
        const ok = order !== 'windows-first' || build !== 'main';
        const archive = await readArchive(bytes, 'hit');
        const source = ok ? 'support-policy' : 'skills';
        const base = order + '/' + build + '/';
        for (const [member, original] of [['stdout.json', base + 'stdout.json'], ['image.v5', source + '.v5'],
          ['receipt.json', base + source + '.receipt.json'], ['LICENSE', 'LICENSE'], ['NOTICE', 'NOTICE']]) {
          assert.deepEqual(Buffer.from(archive.get(member)), Buffer.from(files.get(original)));
        }
        const saved = join(temp, name);
        writeFileSync(saved, bytes, { flag: 'wx', mode: 0o600 });
        const outcome = spawnSync(process.execPath, [join(project, 'review.mjs'), '--quote', saved],
          { cwd: temp, windowsHide: true, encoding: 'utf8', timeout: 30000 });
        assert.equal(outcome.status, ok ? 0 : 1, outcome.stderr);
        assert.equal(JSON.parse(outcome.stdout).issue, ok ? null : 'empty-receipt');
        if (!await page.isVisible('#zip')) {
          await page.click('#jump');
          await page.click('#choose-zip');
        }
        await page.setInputFiles('#zip', saved);
        assert.equal(await page.textContent('#answer'), '');
        await page.click('#inspect');
        await page.waitForSelector('#answer b');
        assert.match(await page.textContent('#answer'), ok ? /55 bytes match/ : /zero hits/);
        assert.equal(await page.getAttribute('#answer', 'data-match'), ok ? 'yes' : 'no');
        await page.click('#clear');
      }
      await page.click('#edit');
    }
  }
  await page.goto(local('Quote-check.html') + '#js-zh');
  await page.waitForFunction(() => document.documentElement.lang === 'zh-Hans');
  assert.equal(await page.textContent('#proposal-id'), '#4512');
}

async function checkOriginals(page, temp) {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto(local('Quote-check.html') + '#kept-en');
  await page.reload();
  await page.waitForSelector('#kept[open]');
  for (const key of ['js', 'python']) {
    if (key === 'python') {
      await page.click('[data-host="python"]');
      await page.click('#lang');
    }
    for (const [variant, quote, files] of [
      ['saved', 'yes', 'yes'], ['receipt', 'no', 'no'], ['both', 'yes', 'no'], ['ending', 'yes', 'no'],
    ]) {
      await page.locator('[data-variant="' + variant + '"]').press('Enter');
      for (const [slot, expected] of [['quote', quote], ['file', files]]) {
        assert.equal(await page.locator('#' + slot + '-verdict').evaluate(n => n.parentElement.dataset.match), expected);
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.match(await page.textContent('#difference'), key === 'js' ? /LF → CRLF/ : /CRLF → LF/);
    const examples = [];
    for (const [which, original] of [['a', 'windows-first-pr' + (key === 'js' ? '4512' : '5132')], ['b', 'policy-only-main']]) {
      const [d] = await Promise.all([page.waitForEvent('download'), page.click('#take-' + which)]);
      const name = d.suggestedFilename();
      assert.equal(name, 'sheet-pair-' + key + '-' + which.toUpperCase() + '.zip');
      const path = join(temp, name);
      await d.saveAs(path);
      await d.delete();
      assert.deepEqual(readFileSync(path), readFileSync(join(temp, 'sheet-pair-' + key + '-' + original + '.zip')));
      examples.push(path);
    }
    for (const [n, line] of (await page.textContent('#against-command')).split('\n').entries()) {
      const [node, reader, ...args] = line.split(' ');
      assert.equal(node, 'node');
      assert.equal(reader, 'review.mjs');
      const proc = spawnSync(process.execPath, [join(project, reader), ...args],
        { cwd: temp, windowsHide: true, encoding: 'utf8', timeout: 30000 });
      assert.equal(proc.status, n, proc.stderr);
      const value = JSON.parse(proc.stdout);
      assert.ok(value.matched);
      if (n) assert.deepEqual(value.reviewed, {
        pairMatched: true, sameOutput: false, sameImage: true, sameReceipt: false,
      });
    }
    await page.click('#use-both');
    assert.ok(await page.isVisible('#practice-pair'));
    const [a, b] = examples;
    assert.equal(await page.getAttribute('#choose-both', 'aria-pressed'), 'true');
    await page.setInputFiles('#reviewed', a);
    await page.click('#inspect');
    assert.match(await page.textContent('#answer'), /received sheet-hit|先选择本次收到/);
    await page.setInputFiles('#reviewed', []);
    await page.setInputFiles('#zip', b);
    await page.click('#inspect');
    assert.match(await page.textContent('#answer'), /previously reviewed|独立留存/);
    assert.equal(await page.getAttribute('#answer', 'data-match'), 'no');
    const inspect = async (now, saved, ok) => {
      await page.setInputFiles('#zip', now);
      await page.setInputFiles('#reviewed', saved);
      assert.equal(await page.textContent('#answer'), '');
      await page.click('#inspect');
      await page.waitForSelector('#answer b');
      assert.equal(await page.getAttribute('#answer', 'data-match'), ok ? 'yes' : 'no');
      assert.doesNotMatch(await page.textContent('#answer'), /qr_|sha256|refunds|private-|30 days|14 days/);
    };
    await inspect(b, a, false);
    assert.equal(await page.getAttribute('#answer .verdict', 'data-match'), 'yes');
    assert.match(await page.textContent('#answer .retained'), /output, receipt|程序输出、回执/);
    await page.click('#lang');
    assert.match(await page.textContent('#answer .retained'), /output, receipt|程序输出、回执/);
    await page.click('#lang');
    await inspect(a, a, true);
    assert.match(await page.textContent('#answer .retained'), /All three files|三份文件/);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.click('#use-both');
    assert.equal(await page.textContent('#answer'), '');
    assert.ok(await page.isVisible('#still-selected'));
    assert.ok(await page.locator('#zip').evaluate(el => document.activeElement === el &&
      el.getBoundingClientRect().bottom <= innerHeight + 1 && el.getBoundingClientRect().top >= -1));
    assert.ok(await page.locator('#still-selected').evaluate(el => el.getBoundingClientRect().top >= -1));
    await page.setViewportSize({ width: 390, height: 700 });
    assert.equal(await page.locator('#reviewed').evaluate(x => x.files.length), 1);
    const wrong = join(temp, 'sheet-pair-' + key + '-windows-first-main.zip');
    await inspect(wrong, wrong, false);
    assert.match(await page.textContent('#answer .retained'), /itself does not match|本身就不匹配/);
    await inspect(b, { name: 'private-.zip', mimeType: 'application/zip', buffer: readFileSync(a).subarray(1) }, false);
    assert.match(await page.textContent('#answer'), /previously reviewed ZIP|先前留存的 ZIP/);
    await page.click('#forget');
    assert.equal(await page.textContent('#answer'), '');
    assert.equal(await page.getAttribute('#choose-zip', 'aria-pressed'), 'true');
    assert.ok(await page.isHidden('#reviewed'));
    assert.equal(await page.locator('#zip').evaluate(x => x.files.length), 1);
    assert.equal(await page.locator('#reviewed').evaluate(x => x.files.length), 0);
    await page.click('#inspect');
    await page.waitForSelector('#answer b');
    assert.equal(await page.getAttribute('#answer', 'data-match'), 'yes');
    assert.equal(await page.locator('#answer .retained').count(), 0);
    assert.match(await page.textContent('#answer'), /No saved copy|未对照留存/);
    await page.click('#choose-both');
    assert.ok(await page.isVisible('#reviewed'));
    assert.equal(await page.textContent('#answer'), '');
    await page.click('#clear');
  }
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
  await page.goto(local('Quote-check.html') + '#compare-zh');
  await page.reload();
  await page.waitForSelector('#reviewed');
  assert.equal(await page.getAttribute('html', 'lang'), 'zh-Hans');
  assert.equal(await page.getAttribute('#choose-both', 'aria-pressed'), 'true');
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
  assert.deepEqual(await page.locator('input[type=file]').evaluateAll(items => items.map(e => e.files.length)), [0, 0, 0, 0, 0]);
}

async function checkArchive(page, records) {
  const { archive } = await import(local('lab-archive.mjs'));
  const read = key => records.files.get(key);
  const prefix = 'windows-first/pr4512/';
  const shown = read(prefix + 'stdout.json');
  const receipt = read(prefix + 'support-policy.receipt.json');
  const make = async (stdout = shown, bundle = receipt) => {
    const files = [
      { name: 'stdout.json', data: stdout }, { name: 'image.v5', data: read('support-policy.v5') },
      { name: 'receipt.json', data: bundle },
      ...['LICENSE', 'NOTICE', 'README.txt'].map(name => ({ name, data: Buffer.from('private-note') })),
    ];
    return Buffer.from(await archive(files, 'hit').arrayBuffer());
  };
  const zip = await make();
  const choose = buffer => page.setInputFiles('#zip', { name: 'private-file.zip', mimeType: 'application/zip', buffer });
  const verify = async (buffer, expected, good = false) => {
    await choose(buffer);
    assert.equal(await page.textContent('#answer'), '');
    await page.click('#inspect');
    await page.waitForSelector('#answer b');
    const answer = await page.textContent('#answer');
    assert.match(answer, expected);
    assert.doesNotMatch(answer, /qr_|sha256|refunds|private-|30 days|14 days/);
    assert.equal(await page.getAttribute('#answer', 'data-match'), good ? 'yes' : 'no');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(local('Quote-check.html') + '#zip-en');
  await page.reload();
  await page.waitForSelector('#zip');
  assert.equal(await page.getAttribute('#choose-zip', 'aria-pressed'), 'true');
  assert.equal(await page.isVisible('#stdout'), false);
  await verify(zip, /55 bytes match/, true);
  await verify(await make(shown, read('policy-only/main/support-policy.receipt.json')), /printed receipt ID differs/);
  const edited = JSON.parse(Buffer.from(shown));
  edited.excerpt = edited.quoteCheck.editedQuote;
  await verify(await make(Buffer.from(JSON.stringify(edited))), /First difference at byte offset 47/);
  await verify(zip.subarray(0, -1), /sheet-hit ZIP/);
  const privateExport = JSON.parse(Buffer.from(receipt));
  privateExport.redacted = null;
  privateExport.receipt.caller = 'private-user';
  await verify(await make(shown, Buffer.from(JSON.stringify(privateExport))), /knolo receipt export PRINTED_ID .* --redact/);
  await page.focus('#answer code');
  assert.equal(await page.evaluate(() => window.getSelection().toString()), await page.textContent('#answer code'));
  await page.click('#lang');
  assert.match(await page.textContent('#answer'), /调用者/);
  await verify(zip, /55 字节完全一致/, true);
  await page.click('#clear');
  assert.equal(await page.textContent('#answer'), '');
  assert.equal(await page.getAttribute('#answer', 'data-match'), null);
  assert(await page.evaluate(() => document.activeElement.id === 'zip'));
  await choose(zip);
  // Switch before the worker can respond. No file or report can survive.
  await page.evaluate(() => {
    document.getElementById('inspect').click();
    document.getElementById('choose-files').click();
  });
  assert(await page.isEnabled('#inspect'));
  assert(await page.isVisible('#stdout'));
  assert.equal(await page.textContent('#answer'), '');
  await page.focus('#choose-zip');
  await page.keyboard.press('Enter');
  assert(await page.isVisible('#zip'));
  assert.equal(await page.locator('#zip').evaluate(input => input.files.length), 0);
  await page.click('#inspect');
  assert.match(await page.textContent('#answer'), /sheet-hit ZIP/);
  await page.focus('#choose-files');
  await page.keyboard.press('Space');
  assert.equal(await page.textContent('#answer'), '');
  assert.equal(await page.getAttribute('#choose-files', 'aria-pressed'), 'true');
  await page.goto(local('Quote-check.html') + '#zip-zh');
  await page.waitForSelector('#zip');
  assert.equal(await page.getAttribute('html', 'lang'), 'zh-Hans');
  await verify(zip, /55 字节完全一致/, true);
  await page.goto(local('Quote-check.html') + '#files-en');
  await page.waitForSelector('#stdout');
  assert.equal(await page.getAttribute('html', 'lang'), 'en');
  assert.equal(await page.textContent('#answer'), '');
}

(async () => {
  const { records, python } = await import(local('quote/data.mjs'));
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
    await hostPairs(page, temp, { python, js: records });
    await checkOriginals(page, temp);
    await checkFiles(page, records);
    await checkArchive(page, records);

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
    console.log('Quote check OK. Two hosts, 12 printed pairs in browser and CLI, swapped ID, both evidence ZIPs, single hit, local files and changed data.');
  } finally {
    await browser.close();
    rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
