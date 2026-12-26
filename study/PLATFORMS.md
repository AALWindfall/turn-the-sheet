# Portability notes · 26 December 2026

The reference runs used the release image in [pin.json](../pin.json). The HTML was generated from the same repository. Its SHA-256 is `2068471ffcdb6a809dba9e867a6a89a0c069fd38410c4fade9727625e7f38dae`. No service or logged-in browser profile is needed for the checker.

## Tests performed

| Environment | Checks |
| --- | --- |
| Windows x64 · Node 22.13.0 | [README](../README.md) commands with just the root install, including 73 tests. Then a separate study install, 11 host tests, 40 live searches and the [direct wording comparison](WORDING.md). Both installs used npm 11.19.1, separate empty caches and the public npm registry. The project path contained Chinese characters and a space. |
| Windows x64 · Node 24.22.1 | Clean npm installs from populated caches, 73 tests plus 11 host tests, pair grid, full replay, caller-redacted demo and recipient audit, four external trials with fresh guide queries, [two search tool versions](RETRIEVAL.md), [public fixtures](PUBLIC.md) |
| Windows x64 · Node 22.14.0 | Standalone rebuild check, 73 tests plus 11 host tests, pair grid, full replay, host handoff, repeated CLI audit of the Node 24 receipt transfer, Unicode reference |
| Windows · Edge 138.0.3351.109 and Firefox 153.0 | Offline Playwright contexts, both languages, keyboard navigation, PEF row selection, separate reader sessions, saved route and file downloads, partial replies, six rejected replay edits, stale and edited files |
| Linux x64 guest · Node 22.14.0 | Standalone rebuild check, 73 tests plus 11 host tests, pair grid, Knolo replay, both Windows browser handoffs, reserved Dotify trial, saved and live two-tool routes |

The guest ran on the same PC using QEMU 11.2.0 with software CPU emulation, an Alpine 6.12.115-0-virt kernel and a minimal userspace from Ubuntu Base 24.04.5. It booted without network or host file shares. The test image carried the release code, official Linux Node binary, installed JavaScript dependencies, a public Dotify fixture stream and synthetic handoff files. This exercises a different OS and runtime. It does not test npm registry access from Linux or constitute an independent reader study.

After installing both lockfiles, run `npm run check` for the main suite, grid and replay, `npm run host` for the eleven host tests and `npm run handoff` for a separate recipient and batch exercise. The [Python SDK test](SDK.md) also passed against both Tools versions on both Windows Node runtimes.

## Reader keyboard check

A screen reader in browse mode can use arrow keys to read text instead of changing a radio button. The regular radio groups remain available. On the separate reader page, choose **Use Tab and Space for all choices**. Tab visits each choice and Space selects it. Pressing Space on a selected choice clears it. Selecting another choice replaces it. Switching languages preserves the answers.

We used a second offline guest with Alpine 3.22.8, Firefox ESR 140.11.0, Orca 48.6, AT-SPI 2.56.5 and Xvfb 21.1.19. The checks sent keys with xdotool, inspected focus and Orca’s `SPEECH OUTPUT` text and compared the downloaded replies with Edge. The guest had no sound device. These are software observations with synthetic answers. We did not listen to speech or test with a person, a Braille display or embossed paper.

1. **English, six dots.** Open **Ask a reader** on the first example and save both the private copy and the reader page. Open the reader page separately. Starting in the document, tab past the language and print buttons to the checkbox, then press Space. Visit each choice and enter **Clear, Clear, Clear, Dent, Clear, Dent** in page order. Save the reply. Our run used 22 Tabs and 8 Spaces, including enabling the option and saving. Orca named the six positions, choices and progress from 1 through 6. A follow-up switch to Chinese preserved each choice. The 388-byte download matched Edge on the same generated question. The reply stores `011000` in pair order. Loading it holds the comparison at cell 1, site 4.
2. **Chinese, eight dots.** In the checker use [Interpoint Repair Bench’s workbook](https://github.com/Master-626/interpoint-repair-bench/blob/488b15f0a861de2069e6df85ec31067e74a86ac5/examples/workbook.pef), page 10, row 3. Alternatively enter `12345678 0 123456 0 12345678 0 123456` as the target. Use `123456 0 12345678 0 123456 0 12345678` as the simulated back, unknown order, eight dots and **Stronger check**. Switch the interface to Chinese and save a reader page. The prompts were 1/7, 2/1, 3/8, 5/8 and 7/7 (cell/site). Select **无凹点、无凹点、有凹点、无凹点、有凹点**. After Esc dismissed a browser prompt, the run used 19 Tabs and 7 Spaces. Orca reported the locations, choices and progress in Chinese. The 341-byte reply matched Edge, with `01100` in pair order. Loading it selected scan and a front match.

The CLI accepted both downloaded replies and reproduced the browser reports. Only compare reply bytes for the very same question, since a new question gets a new ID. Use an isolated test profile for any screen reader debugging. Debug logs can include text from other applications.

### Keyboard checks on the main page

1. Focus **Replay the search**, press Space and tab from **Close** through the three examples. Orca reported the short findings and the three file buttons under **Check the files with Knolo**. Escape returned to the opener.
2. Reopen the dialog. Follow **Try “paired observation” → Check the simulated paper**. The output included one retry, three complete rules, the contradiction at site 4 in cell 1 and a warning on **Wrong end** that a full reversal still fools the checker. Expand **Four searches behind this replay** and tab to the first download. It was announced as **Save tools-0.2.5.json**.
3. Select **How it works → Try a sample PEF page → Find the row**. The initial controls carried the page width, grid and counting instructions. Enable the Tab and Space option. **Clear, Dent** gave no matching row. Use **Clear observations**, then **Clear, Clear**. Orca reported that only row 2 fit and that the physical row and both ends should be checked. **Preview row 2** returned focus to the row selector.

A toggle change or the opening of a nested dialog could interrupt an announcement in earlier runs. The checker attaches the findings to focusable controls as well as displaying them. The two final keyboard passes both exposed the reversal warning and row instructions. The second included the no-match and reset steps. We did not test other screen readers.

### Layout and contrast spot checks

We ran axe-core 4.11.1 over 43 states in Edge, including narrow, Chinese and button-mode views. No definite violation or measured horizontal overflow was reported. For 140 contrast items needing review, we compared screenshot backgrounds with computed text colors. The 133 ordinary measurements had ratios above 5.56 to 1. For the other seven, emulated light and dark forced colors each showed 21 to 1 at the highest-contrast text pixels. These samples do not establish general conformance.

### Additional PEF checks

In Edge, the row selector agreed with an independent XML extraction on 215 available rows out of 243 row elements in seven public files. We used [five PEF examples](https://github.com/braillespecs/pef/tree/589cf1f1cb9e4a56f2fe4ccf85c6a86fb0ceb0a6/src/examples) (`6-dot-chart`, `8-dot-chart`, `butterfly`, `extended` and `poem`), the workbook above and [a replacement job](https://github.com/Master-626/interpoint-repair-bench/blob/488b15f0a861de2069e6df85ec31067e74a86ac5/docs/sample-job/replacement.pef). For the first available row on each of 27 pages, simulated backs matched in both declared recording orders, 54 checks. These files exercise literal row selection. Page margins, duplex alignment and full schema validation are outside this test.

## Repeat with two systems

Install the locked packages on both hosts as in [VERIFY](../VERIFY.md). With Playwright available to Node on the first machine, run the two browser checks. The optional browser driver is outside the runtime dependencies. Use a Playwright-managed Chromium or set `CHROMIUM_PATH` to the full path of a compatible browser. For a Playwright Firefox installation, set `SHEET_BROWSER` to `firefox`. Our driver version was 1.62.1. For a local test installation with both managed browsers, use the following commands after the root `npm ci`. The browser binaries are optional and require a separate download.

```sh
npm install --no-save --ignore-scripts --no-audit --no-fund playwright@1.62.1
npx --no-install playwright install chromium firefox
```

From the repository root, run

```sh
node browser-check.cjs
node handoff-check.cjs sheet-session-test
```

The second command writes the **synthetic** private question, reply and expected report in a fresh directory. It uses an independent browser context for the reader. Only for this test, transfer the synthetic JSON files to the second machine. Run

```sh
node proof.mjs accept sheet-session-test/private.json sheet-session-test/reply.json --report sheet-session-test/replayed.json --receipts sheet-evidence-test
node proof.mjs audit sheet-evidence-test
node -e "require('node:assert/strict').deepEqual(require('./sheet-session-test/report.json'),require('./sheet-session-test/replayed.json'))"
```

Expected findings are `scan` and `scan`, followed by `conflict` with reason `guard` and `revisit` equal to `[{"cell":1,"site":4}]`. The comparison stays null. IDs change between independent runs.

`npm run browser` runs both browser checks without retaining the example files. The checks cover machine-readable labels, keyboard controls and selected viewport widths down to 320 CSS pixels. They do not measure spoken output, physical Braille legibility or accessibility for every reader.
