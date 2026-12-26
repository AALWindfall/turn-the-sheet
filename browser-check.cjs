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
    assert.equal(
      await page.innerText('#compareCommand'),
      'node proof.mjs compare files.v5 study/' + key + '-0.2.2.json study/' + key + '-0.2.5.json'
    );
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
  // Reapply the saved reads to the exact image slices. A bad slice, missing
  // evidence or a shortened rule must never advance to the simulated paper.
  assert.deepEqual(
    await page.evaluate(async () => {
      const paths = await replaySearch(spotBundle);
      return paths.map((path) => ({
        steps: path.trace.map(({ card, action }) => [card, action]),
        marks: simulatePaper(2, path.rules, path.references).marks,
      }));
    }),
    [
      {
        steps: [
          ['spots', 'use'],
          ['cross', 'use'],
          ['drift', 'use'],
        ],
        marks: '011000',
      },
      {
        steps: [
          ['blank', 'retry'],
          ['spots', 'use'],
          ['cross', 'use'],
          ['drift', 'use'],
        ],
        marks: '011000',
      },
    ]
  );
  assert.equal(
    await page.evaluate(async () => {
      const mutations = [
        (r) => r.offsets[r.evidence.spots.objectId][0]++,
        (r) => r.offsets[r.evidence.drift.objectId][1]--,
        (r) => {
          r.guide[7] += ' ';
        },
        (r) => {
          delete r.files['short-0.2.5.json'];
        },
        (r) => {
          r.files['files.v5'] = btoa('different');
        },
        (r) => {
          r.reads.short[1].file = 'control-0.2.5.json';
        },
      ];
      let held = 0;
      for (const change of mutations) {
        const other = structuredClone(spotBundle);
        change(other);
        try {
          await replaySearch(other);
        } catch {
          held++;
        }
      }
      return held;
    }),
    6
  );
  async function replayByKey(zh) {
    await page.fill('#front', '1 0 123 456');
    await page.fill('#back', '1 2 3 4');
    await page.focus('#openReads');
    await page.keyboard.press('Space');
    for (const id of ['choose-tools', 'choose-short', 'choose-control', 'readNext']) {
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.id), id);
    }
    await page.keyboard.press('Enter');
    await page.waitForSelector('#applyRules[data-key="short"]');
    assert.equal(await page.innerText('#searchPhrase'), 'paired observation');
    assert.match(await page.innerText('#readState'), zh ? /重试 1 次/ : /1 retry/);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'applyRules');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#tour[open]');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'tour2');
    assert.equal(await page.getAttribute('#tour2', 'aria-describedby'), 'paperNote tourResult tourWhy');
    assert.equal(await page.getAttribute('#tour3', 'aria-describedby'), 'tourHint3');
    assert.match(await page.textContent('#tourHint3'), zh ? /仍会误判/ : /still fools/);
    assert.match(await page.innerText('#tourOrigin'), zh ? /三条规则/ : /Three rules/i);
    assert.match(await page.innerText('#tourWhy'), zh ? /第 1 方的右上/ : /site 4 in cell 1/);
    assert.ok(!(await page.isVisible('#tryHandoff')));
    assert.ok(!(await page.isVisible('#seeEvidence')));
    assert.equal(await page.locator('#routeReads li').count(), 4);
    await page.click('#routeProof summary');
    const route = [
      ['tools', 'study/tools-0.2.5.json'],
      ['short', 'study/short-0.2.5.json'],
      ['cross', 'receipt-cross.json'],
      ['control', 'study/control-0.2.5.json'],
    ];
    for (const [index, [key, file]] of route.entries()) {
      const raw = readFileSync(join(__dirname, file));
      const { receipt } = JSON.parse(raw);
      const line = page.locator('#routeReads li').nth(index);
      assert.equal(await line.locator('span').innerText(), receipt.query);
      assert.ok((await line.locator('code').innerText()).includes(receipt.receiptId));
      assert.match(
        await line.locator('strong').innerText(),
        index ? /Use|采用/ : /Reject and retry|舍弃并重试/
      );
      if (!zh) {
        const pending = page.waitForEvent('download');
        await line.locator('#route-' + key).click();
        const item = await pending;
        assert.equal(item.suggestedFilename(), file.split('/').pop());
        const chunks = [];
        for await (const c of await item.createReadStream()) chunks.push(c);
        assert.deepEqual(Buffer.concat(chunks), raw);
      }
    }
    assert.ok(await page.locator('#tour').evaluate((d) => d.scrollWidth <= d.clientWidth + 1));
    await page.click('#routeProof summary');
    assert.ok(await page.locator('#tour').evaluate((d) => d.scrollWidth <= d.clientWidth + 1));
    await page.click('#tour3');
    assert.equal(await page.getAttribute('#tour2', 'aria-describedby'), 'tourHint2');
    assert.equal(await page.getAttribute('#tour3', 'aria-describedby'), 'paperNote tourResult tourWhy');
    assert.match(await page.innerText('#tourResult'), zh ? /仍会误判/ : /still fools/);
    await page.click('#backToSearch');
    assert.equal(await page.innerText('#searchPhrase'), 'paired observation');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'openReads');
    assert.equal(await page.inputValue('#front'), '1 0 123 456');
    assert.equal(await page.inputValue('#back'), '1 2 3 4');
  }
  await replayByKey(false);
  // A mismatched card must be visible to the user too, with no paper dialog.
  await page.click('#openReads');
  await page.evaluate(() => {
    spotBundle.offsets[spotBundle.evidence.cross.objectId][0]++;
  });
  await page.click('#readNext');
  await page.waitForFunction(() =>
    document.getElementById('readHeadline').textContent.startsWith('Replay stopped')
  );
  assert.equal(await page.isVisible('#tour'), false);
  assert.equal(await page.isVisible('#applyRules'), false);
  await page.evaluate(() => {
    spotBundle.offsets[spotBundle.evidence.cross.objectId][0]--;
  });
  await page.keyboard.press('Escape');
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
  await page.setViewportSize({ width: 320, height: 650 });
  await replayByKey(true);
  console.log('Verified both saved routes, refused six inconsistent replays and preserved private rows.');
  await page.click('#lang');
  await page.click('#openHelp');
  await page.click('#sampleBook');
  await page.click('#openLocator');
  await page.check('#loc-s0-1');
  await page.check('#loc-s1-1');
  assert.match(await page.innerText('#locateStatus'), /Only row 1/);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'openLocator');
  assert.equal(await page.innerText('#pefValue'), '1 24 0 145');
  await page.click('#closePEF');
  // Same width, uneven row numbers. The target never participates in the plan.
  const chart = Array.from({ length: 16 }, (_, i) => {
    const cell = String.fromCodePoint(0x2800 + 8 * (i % 8) + (i >= 8 ? 64 : 0));
    return '<row>⠃' + cell + '⠀' + cell + '</row>';
  });
  const xml = readFileSync(join(__dirname, 'practice.pef'), 'utf8')
    .replace('rows="3"', 'rows="18"')
    .replace(/<page>[\s\S]*?<\/page>/, '<page><row/>' + chart.join('') + '</page>')
    .replace(/<page>\s*<row>⡀[\s\S]*?<\/page>/, '<page><row>⠀</row><row>⠀</row></page>');
  await page.setInputFiles('#pefFile', {
    name: 'synthetic.pef',
    mimeType: 'application/x-pef+xml',
    buffer: Buffer.from(xml),
  });
  await page.waitForSelector('#pef[open]');
  await page.click('#openLocator');
  const questions = await page.locator('#locate legend').allTextContents();
  assert.equal(questions.length, 8);
  assert.match(await page.innerText('#locateScope'), /16 rows of 4 cells · 8-dot/);
  for (let i = 0; i < 8; i++) await page.check('#loc-s' + i + '-0');
  assert.match(await page.innerText('#locateStatus'), /Only row 2/);
  await page.check('#loc-s0-1');
  assert.match(await page.innerText('#locateStatus'), /No row fits/);
  assert.ok(!(await page.isVisible('#locatePreview')));
  await page.check('#loc-s4-1');
  assert.match(await page.innerText('#locateStatus'), /Only row 3/);
  await page.click('#locatePreview');
  assert.equal(await page.inputValue('#pefRow'), '1');
  await page.click('#openLocator');
  assert.deepEqual(await page.locator('#locate legend').allTextContents(), questions);
  assert.equal(await page.locator('#locate input:checked').count(), 0);
  assert.ok(await page.locator('#locate').evaluate((d) => d.scrollWidth <= d.clientWidth + 1));
  await page.click('#closeLocator');
  await page.selectOption('#pefPage', '2');
  await page.click('#openLocator');
  assert.match(await page.innerText('#locateStatus'), /same pattern.*1, 2/);
  assert.ok(!(await page.isVisible('#locatePreview')));
  await page.click('#closeLocator');
  await page.click('#closePEF');
  await page.waitForFunction(() => !document.querySelector('#locateStatus').textContent);
  console.log('Same-width rows, unknown order, duplicate patterns and a single flipped answer checked.');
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
  assert.ok(!(await page.isVisible('#routeProof')));
  for (const [i, outcome] of ['front matches', 'would be wrong', 'catch the slip', 'still fools'].entries()) {
    await page.click('#tour' + i);
    assert.ok((await page.innerText('#tourResult')).includes(outcome));
  }
  await page.click('#seeEvidence');
  assert.match(
    await page.innerText('#sources'),
    /node node_modules\/@knolo\/cli\/bin\/knolo.mjs receipt verify receipt-drift.json --pack files.v5/
  );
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

async function upgradeViewer(browser) {
  const context = await browser.newContext({ offline: true });
  const p = await context.newPage(), errors = [];
  const file = pathToFileURL(join(__dirname, 'Reader-check.html')).href;
  p.setDefaultTimeout(5000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => { if (r.url() !== file) errors.push('Unexpected request'); });
  await p.goto(file);
  for (const width of [1200, 320]) {
    await p.setViewportSize({ width, height: 850 });
    for (const [id, all, first] of [[43, false, true], [39, true, false], [138, false, true], [35, false, false]]) {
      await p.click('[data-case="' + id + '"]');
      for (const [mode, ok] of [['all', all], ['first', first]]) {
        await p.focus('#' + mode);
        await p.keyboard.press('Space');
        assert.equal(await p.locator('#verdict.ok').count(), Number(ok));
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
    }
    await p.click('#lang');
  }
  // The exploratory view starts at the same case, even under a narrower filter.
  await p.click('[data-case="43"]');
  await p.click('#all');
  await p.click('#browse');
  const count = async (n) => assert.equal(await p.locator('#pick option').count(), n);
  const current = async (n) => assert.match(await p.locator('#pick option:checked').innerText(), new RegExp('^#' + n + ' '));
  await count(277);
  await current(43);
  await p.click('#lost');
  await count(40);
  await p.click('#first');
  await current(43);
  await count(277);
  await p.click('#different');
  await count(34);
  await p.click('#all');
  await count(34);
  await current(43);
  await p.click('#exclude');
  await count(125);
  assert.ok(await p.isDisabled('#lost'));
  assert.equal(await p.isDisabled('#different'), true);
  assert.match(await p.innerText('#summary'), /121 \/ 121/);
  await p.focus('#jump');
  await p.keyboard.press('Enter');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'headline');
  await p.click('#reset');
  const examples = JSON.parse(await p.textContent('#saved'));
  const rows = examples.map(({ firstProbe, ...r }, i) => ({ ...r, input: i + 1 }));
  const report = { before: '0.2.2', after: '0.2.5', excerptBytes: 1600, require: 'all-ranges', checked: 4, failed: 3, rows };
  const open = (r) => p.setInputFiles('#file', {
    name: 'report.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(r)),
  });
  await open(report);
  await p.waitForSelector('#pager:not([hidden])');
  assert.equal(await p.locator('#pick option').count(), 4);
  assert.match(await p.innerText('#probeText'), /734/);
  await p.click('#lost');
  await count(3);
  await p.click('#different');
  await count(3);
  await p.click('#next');
  await current(2);
  await p.setInputFiles('#file', {
    name: 'local.json', mimeType: 'application/json',
    buffer: Buffer.from('\ufeff' + JSON.stringify(report), 'utf16le'),
  });
  await p.waitForSelector('#every[aria-pressed=true]');
  await count(4);
  await current(1);
  await open({ ...report, failed: 0 });
  await p.waitForSelector('#notice:not([hidden])');
  assert.ok(await p.isHidden('#work'));
  await p.click('#reset');
  assert.ok(await p.isVisible('#samples'));
  assert.deepEqual(errors, []);
  await context.close();
  console.log('Offline upgrade viewer passed.');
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
    await upgradeViewer(browser);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
