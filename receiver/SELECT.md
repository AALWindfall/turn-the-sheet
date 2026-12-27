# Select the passage you meant

[Download the self-contained page](Select-a-passage.html) with **Download raw file**. Open it locally in a recent browser. The page includes Knolo Core 6.2.4, a fictional dispatch log, one image, four caller-redacted search receipts and the reviewed file's citation. No install, login or network is needed.

## Read the result with the keyboard

In the example, press Tab from **195** to focus the result heading. It names the shift and crate, the number of bytes received and the shortfall. With the evening crate and a limit of 194, expect 27 of 30 bytes and 3 bytes missing. You can focus the heading again if your screen reader missed a live update. Checking a custom passage gives its entry number and byte range in that same place. Tab from the button that hides the excerpt to reach it.

## One sentence, two crates

The morning and evening teams both wrote “封签完好，准予移交。” (Seal intact, release for handover.) The same words occur twice in **entry 2** of the reviewed search. The morning entry describes crate A17. A91 is the evening crate. A search for `dispatch` can return the correct card and only the morning sentence.

Choose **Morning** or **Evening**, then change the limit. Each button checks a separate saved search against the [reviewed receipt](dispatch-review.json). Try **Select in the original log**. The page selects your line in the actual excerpt. Drag across another passage, or move with the arrow keys and hold Shift to select. Choose **Check selection**. Changing the selection clears the old answer and its draft.

| Limit per hit | Returned on this card | A17 · [51, 81) | A91 · [165, 195) |
| --- | --- | ---: | ---: |
| [81 bytes](dispatch-first.json) | [0, 81) | 30 / 30 | 0 / 30 |
| [194 bytes](dispatch-short.json) | [0, 192) | 30 / 30 | 27 / 30 |
| [195 bytes](dispatch-full.json) | [0, 195) | 30 / 30 | 30 / 30 |

The Chinese full stop needs three bytes. At 194 only two fit, so the excerpt stops at 192. Even at 195 the card has 88 more bytes. The test concerns the passage a reader selected. It cannot establish whether a crate was actually released or what text an application displayed.

## Try the original worksheet

Open **Select in my files**. Choose [files.v5](../files.v5), [receipt-spots.json](../receipt-spots.json) as the reviewed receipt, and [current.json](current.json) as the new one. For the optional citation, save `review.cite.json` under **View pins and evidence** in [the original receiver](Check-the-rule.html). It contains just the `spots.cite` object from [the worksheet evidence](../evidence.json). Verify the files and show entry 1. Select the full one-line JSON rule starting with `{"id":"paired-sites/1"`, including its final two braces.

The answer is **162 / 163** at [1037, 1200). Replace the new receipt with [retest.json](retest.json) and check again for **163 / 163**. Using the text box positions [944, 1107) directly as bytes would test a different, fully covered passage. Both numbers are valid byte boundaries. The [numeric receiver](README.md) remains available for readers with a known byte range.

## How it checks your files

- Use a trusted local copy, an image you may inspect and two caller-redacted search receipts. Redaction retains the query. Compare the pins to an independent record. A [saved CLI citation](dispatch.cite.json) checks the reviewed file's exact digest and pack identity. Anyone with the files can regenerate a citation.
- [The existing verifier](inspect.mjs) checks both receipts against the image and compares their scope. [Selection](selection.mjs) checks the three file digests again before showing or measuring a requested entry. Showing text puts that reviewed passage on the screen. Use **Hide and clear text** when done.
- The page maps the endpoints directly into that occurrence. Offsets are zero-based UTF-8 bytes with an exclusive end. It preserves BOMs and maps displayed line breaks back to CR, LF or CRLF. It rejects split surrogate pairs. A visual character may contain several code points, and invisible marks can affect the interval.
- Each measurement stays inside the reviewed excerpt. A single recorded range on the same object must cover it. The page never fills a gap from another hit or the rest of the image. It reports changed questions and reused receipt IDs separately.
- Limits are 8 MiB per image, 1 MiB and 1,000 entries per receipt, 16 KiB per citation, 65,536 UTF-8 bytes per displayed excerpt and 20 seconds per worker operation.

## Verify or reproduce

From the repository root with Node 22.13+ and npm, use the locked dependencies. Keep the original file bytes when cloning.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node --test receiver/selection.test.mjs
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify receiver/dispatch-review.json --pack receiver/dispatch.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite receiver/dispatch-review.json --pack receiver/dispatch.v5
node proof.mjs coverage receiver/dispatch.v5 receiver/dispatch-review.json receiver/dispatch-first.json 2 51 81
node proof.mjs coverage receiver/dispatch.v5 receiver/dispatch-review.json receiver/dispatch-first.json 2 165 195
```

The last two commands exit 0 and 1 respectively. Compare the citation with [dispatch.cite.json](dispatch.cite.json). The [image](dispatch.v5) SHA-256 is `235bac6af3ba53639991c216e567477a22d08742ea60cf89a183590cc6ee924b`. Its state root is `sha256-f6fd40d0628d3b5f9df2d309dc94e99c77b295b0edb831802d7720ece83cc72e`.

For an ordinary text search with ordered prefix excerpts, **Take this selection to a live MCP check** saves a draft `check.json` for [the proposed preflight example](https://github.com/AALWindfall/knolo-core/blob/efb65dbafb479d32a0307f6a24026737ea29fa1f/examples/search-preflight/README.md#gate-a-real-configuration). It requests one range at the reviewed hit limit. It contains a mount name, object ID and digest, with no text, rank condition, paths, probe or permission to run. Review these fields independently. The page makes no live request.

In that separate checkout, use an approved single-mount test configuration, the reviewed bundle, the draft and a fresh output directory. For this fixture the mount is `room-b7`, the principal is `box:reader` and the request limit is 2. Set the test host to two hits and 81 bytes per hit, then try 194 and 195 in separate runs. The command returns 1 when the current response falls short. Check any publisher reference separately, since new preflight exports omit it.

To rebuild, run `npm ci --prefix receiver --ignore-scripts --no-audit --no-fund` then `node receiver/build-selection.mjs --check`. Omit `--check` to regenerate. With Playwright, Chromium and Firefox available as for [the original browser test](browser.cjs), run `node receiver/selection-browser.cjs`. Set `SHEET_BROWSER=firefox` for the second engine.

The dispatch records are original fictional examples by OpenAI Codex and AALWindfall. Searches used Core 6.2.4, Tools 0.2.5 and CLI 6.2.11 locally. The page reuses Knolo verification and this repository's coverage and draft logic. [Notices](NOTICE) · [Apache-2.0](../LICENSE)
