# Follow a receipt from the same search

[**Open the guide**](https://turn-the-sheet.frankpistachio8.chatgpt.site/start/#en) · [Find the printed ID](https://turn-the-sheet.frankpistachio8.chatgpt.site/start/#example-en) · [中文](https://turn-the-sheet.frankpistachio8.chatgpt.site/start/#zh) · [Offline page](../Start.html)

Knolo’s Microsoft Agent Framework Python example printed a refund quote beside the receipt for the Windows guide. The receipt passes. Open it and look for **0 hits**. The other receipt from that same search records the policy hit.

1. Open `Start.html` in a recent browser with Web Workers. Select **Run verify & cite for 61 receipts**. The page checks the included records locally against their four V5 images. It starts with no results.
2. Choose **See a printed ID with zero hits**. Expand **View local verify and cite output**. Compare `verify.receiptId` with the ID the program printed. The receipt's own `returned` list is empty.
3. Choose **See the policy receipt from this run**. Same question, one hit, different ID. Follow the link to the Python output to check the 55 bytes and compare [the proposed change](https://github.com/HiveForensics-AI/knolo-core/pull/5132). [Try the JS example](https://turn-the-sheet.frankpistachio8.chatgpt.site/start/#js-example-en).

The guide groups the exports by exercise. You can filter by receipt ID, question, source file or local result. In an expanded record, download the original JSON and its V5 image. After a successful run, you can also save the two command results. These files contain public examples. Receipt integrity alone cannot tell you whether a quote came from that source, whether a reader received enough text or whether a claim is true.

| Group | Exports | Original files |
| --- | ---: | --- |
| Worksheet | 9 | [Guide and receipt list](../evidence.json) |
| One byte short | 2 | [1,199 bytes](../receiver/current.json) and [1,200 bytes](../receiver/retest.json) |
| OpenAI Agents JS | 10 | [Six runs](../quote/recording.json) |
| Microsoft Agent Framework Python | 10 | [Six runs](../quote/framework.json) |
| Windows | 24 | [Eight paired runs](../receipt-map/recording.json) |
| Classroom | 6 | [Three two-source runs](../offline/classroom.json) |

The checker works with `Start.html` alone. Extract the whole project ZIP for its links to the other local exercises. If you serve the extracted directory with a static server, open its `Start.html` at the path where you placed it. The **Windows example · web** extension and GitHub links open online. The [classroom](../Receipt-map.html) runs fresh local searches. The [quote comparison](../Quote-check.html) and this page replay saved material. Keep private files offline.

## Check the same evidence without a browser

With Node.js 22.13+ in the extracted project, run `node review.mjs`. This also checks the delivered rows, the rule bytes and the two tutorials’ printed pairs. To recheck a single download using the published CLI 6.2.11, install the project dependencies and replace the example filenames with your downloads.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify RECEIPT.json --pack IMAGE.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite RECEIPT.json --pack IMAGE.v5
```

## Reproduce the guide

Run these commands from the project root after the root install.

```sh
node guide/check.mjs
npm ci --prefix receiver --ignore-scripts --no-audit --no-fund
node guide/build.mjs --check
```

[The native check](check.mjs) compares the embedded inputs with the original exports, then calls the unbundled CLI on each pair using regular files. [The browser worker](worker.mjs) uses the same `runReceiptCli` with Core 6.2.4 and the [in-memory file adapter](../memory-io.mjs). It processes one record at a time and clears the mount between records. The page makes no new searches during replay.

To compare all 122 outputs, each test sorts the 61 objects `{id, verify, cite}` by ID, sorts object keys recursively, and hashes the compact UTF-8 JSON array without a final newline. The expected SHA-256 is `542de72c7055946d40db4b7ec0898c45eb93c810b67db9d74c3e08ed7724b1eb`. The build also checks the receipt index, compiler version and all 90 imported Knolo package files. Rebuild with `node guide/build.mjs`.

For the optional [browser test](browser.cjs), make Playwright available on `NODE_PATH` and use its installed Chromium or `SHEET_BROWSER=firefox` with its Firefox browser. Run `node guide/browser.cjs`. The test reads each displayed result, follows the two receipts from one run, downloads original files and retries with a different V5 in place of the policy image. Exactly the 12 policy receipts must fail. The test also checks a static subdirectory, a broken image encoding, and four incomplete or unreadable archive cases.

[License](../LICENSE) · [Image credits and upstream sources](../NOTICE)
