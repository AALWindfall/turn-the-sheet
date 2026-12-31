# Receipt map

**[Try the two-source check](https://turn-the-sheet.frankpistachio8.chatgpt.site/receipts/)** · [Read the worksheet](#read-the-worksheet) · [Offline HTML](../Receipt-map.html) · [The original worksheet](../README.md#why-one-byte-matters) · [Credits](../NOTICE)

A local Knolo search returns one receipt per image. A host can show a correct excerpt and attach another image's perfectly valid receipt. Receipt map compares the **last JSON sent by a host** with the original search and its exports. A second check shows whether a reader with a fixed limit would reach a required passage.

[![Three Windows results paired with a zero-hit TrialAtlas receipt. Attach both receipts to cover all three.](../receipt-map.png)](https://turn-the-sheet.frankpistachio8.chatgpt.site/receipts/)

**Want to check just one quote?** Expand a hit and choose **Save this hit + receipt**. The ZIP includes your query, the original search hit, the matching source and its own export. Open [Quote check](../quote/README.md#check-your-own-output) to compare those three files. The saved hit comes from the search, before any edits to the simulated display.

| Try this in the page | What to look for |
| --- | --- |
| CRLF → Attach both receipts | Open a Windows hit and compare its receipt ID with the printed one. Attach both receipts to restore all three matches. |
| Try mixed hits → Show required text | All six rows match. With a two-hit budget, the reader misses the 201-byte passage at #4. Search Windows alone to move it to #1. |
| Worksheet → swap the order | The 163-byte rule moves from #4 to #2. Keep the order and try the Windows task. Its target is now late. |
| Zero hits / Aliases | Even an empty source needs a receipt. Two names for the same image can return identical object IDs. |
| Edit a row | Change one character or remove one receipt. The checker identifies the first affected row or the missing source list. |

The page runs Tools 0.2.5 with an in-memory adapter. It simulates the three host outputs and uses CLI 6.2.11 to check fresh exports. The three reading targets are pinned in [the Windows plan](../windows-questions.json) and [the worksheet plan](../questions.json). Custom questions have no assumed target.

## Read the worksheet

[**Try the classroom**](https://turn-the-sheet.frankpistachio8.chatgpt.site/receipts/#worksheet-en) · [中文](https://turn-the-sheet.frankpistachio8.chatgpt.site/receipts/#worksheet-zh) · [Offline HTML](../Receipt-map.html) → **Worksheet**

A teacher supplies a six-dot row, `4 15 0 124`, copied from the back of a Braille sheet. We need the rule for asking a second reader where to look. The teacher’s record is a separate input. The browser searches two pinned images locally for *Which paired observation can test both ends?* and requests two hits per image.

Keep **Hit limit** at **2**. All three views below match both delivered rows and both receipts.

| In the browser | Where is the rule? | What can the reader do? |
| --- | --- | --- |
| Windows first · 1,200 | #4, outside the first two | Wait. Neither row contains the rule. |
| Worksheet first · 1,200 | #2, all 163 bytes | Ask about cells **1 and 4**. |
| Worksheet first · 1,199 | #2, 162 bytes | Wait. The last `}` closes only the inner table. |

Changing the order or byte cap starts a fresh search. Changing **Hit limit** reuses the response. Try reading four rows with Windows first. The [reader](lesson.mjs) sees only the matched rows within the limit. The [diagnostic view](lesson-view.mjs) can show a later hit so you can see what went missing. The rule occupies UTF-8 bytes `[1037, 1200)` in the [pinned card](../questions.json).

With the back facing you and the top edge up, count cells from the left. Check each marked cell’s upper-left site. Simulate **01** for no dent then a dent. This fits a left-to-right scan. **10** fits a right-to-left punch log, **00** conflicts with both, and **?0** needs another look. These are simulated observations. No physical reader study was conducted.

### Recheck exactly what the reader got

1. In **Save and recheck ZIP**, use **Copy reference** and keep it separately. Select **Save reader ZIP**. Only `display.json` contains the rows delivered to the reader. The archive also contains the complete result, images and receipts, including sources with no visible row. It omits simulated observations.
2. Select **Use this reference to check a ZIP**, then choose the download. To test a separate recipient, open [Check my files](https://turn-the-sheet.frankpistachio8.chatgpt.site/receipts/#audit-en) in another browser, paste the independently saved reference and choose the same ZIP.
3. To check from a terminal, use Node.js 22.13+ and a [trusted copy of review.mjs](../offline/README.md). The classroom shows the full command. Substitute your file name and the code you saved.

```sh
node review.mjs FILE.zip REFERENCE
```

**Try the wrong limit.** With Windows first, save the two-row ZIP. Increase the hit limit to four without changing the search. The digest below the commands stays the same, but the reference now starts with `worksheet:4:`. Check the earlier ZIP with the new reference. Two rows are missing, so `request` must be `null`. The verifier never takes a digest, limit or task from a ZIP name or README.

For an earlier export, use its raw capture digest, the original limit and the extracted directory.

```sh
node review.mjs DIR DIGEST --top 2
node review.mjs DIR DIGEST --top 2 --worksheet
```

Both commands compare the handoff with the original search. The second gives only matched rows to the [worksheet reader](lesson.mjs). For Windows first, expect `delivery.ok` to be true and `request.state` to be `missed`. With the worksheet first, expect `ask` at 1,200 or `short` at 1,199.

With a worksheet reference or `--worksheet`, exit **0** means the reader can ask. Exit **1** means insufficient text or an incorrect delivery. Exit **2** means the invocation or evidence could not be checked. An independent capture is essential for checking cross-image order. A digest supplied together with untrusted data cannot establish origin.

### Repeat with a live MCP server

Install from the project root to run Tools 0.2.2. Add the study install to match the browser’s Tools 0.2.5.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node proof.mjs classroom
npm ci --prefix study --ignore-scripts --no-audit --no-fund
node proof.mjs classroom study
```

Each run launches published MCP 0.2.4 over stdio, makes four searches, verifies and cites eight fresh exports, and rejects all four swapped quote receipts. The rule moves from #3 to #1 with 0.2.2 and #4 to #2 with 0.2.5. Both versions give the same answers at limits of two and four rows. Exit 0 here means the experiment reproduced every expected outcome, including the cases where the reader has to wait.

## Replay the recorded example

From the project root with Node.js 22.13+ and npm, run

```sh
npm ci --ignore-scripts --no-audit --no-fund
node receipt-map/replay.mjs
```

This offline check uses [recording.json](recording.json) and the two V5 files. It verifies the image pins, replays **24 distinct caller-redacted exports**, matches each CLI `verify` and `cite` output, and compares the printed object IDs with the audit records. You can check every case without installing a second repository.

| Four queries × two mount orders | Cases | Coverage |
| --- | ---: | --- |
| [Original Windows example](https://github.com/HiveForensics-AI/knolo-core/blob/978831c6cb32f3da5c7cd81d7ba4c0d2cb44da7b/examples/windows-node-ci-pack/query.mjs) | 3/8 | The one printed receipt includes 11 of 22 displayed IDs. |
| [Windows only, proposed in #4166](https://github.com/AALWindfall/knolo-core/blob/d81303b63fa5146aea1e87170829ec9add375ad2/examples/windows-node-ci-pack/query.mjs) | 8/8 | Keeps all 16 Windows hits and omits six TrialAtlas hits. |
| Reconstruct both sources from the original exports | 8/8 | All 22 IDs have their own source and receipt. Both sources appear even with zero hits. |

The first two rows require a Windows receipt covering every displayed hit, including the correct source for an empty result. The third row asks a different question. Can the two original audit records account for both sources together? This reconstruction was done here. Counts include repeated hits across cases.

The recording contains the parsed stdout of 16 runs and exact redacted CLI export bytes. It was made with MCP 0.2.7, Tools 0.2.5, Core 6.2.8 and CLI 6.2.14. Each query asked for up to three hits per pack and 1,024 bytes per excerpt. Cases use [hdf-cmd's Windows guide](https://github.com/HiveForensics-AI/knolo-core/tree/978831c6cb32f3da5c7cd81d7ba4c0d2cb44da7b/examples/windows-node-ci-pack/verification) and [plasticmemories-0823's TrialAtlas](https://github.com/plasticmemories-0823/trialatlas/tree/7efb49ae7ef0ea017277ab93d3c17015e2952041/pack), both Apache-2.0. The recording links the scripts to their output. A per-pack receipt alone cannot establish that link.

## Make a fresh example

After the root install above, add the separate locked MCP environment. Use a new output directory.

```sh
npm ci --prefix study --ignore-scripts --no-audit --no-fund
node proof.mjs map --receipts review
```

This starts published MCP 0.2.4 with Tools 0.2.5 over stdio, runs 16 searches and checks 24 new receipts. It saves the mixed case with TrialAtlas first. Copy the last output line, the SHA-256 of `review/capture.json`, to a separate trusted location. Substitute that hex string for `DIGEST` below.

```sh
node receipt-map/check.mjs review DIGEST
node receipt-map/check.mjs review DIGEST --display review/first.json
```

The first command matches **6/6** rows and exits 0. The second finds **3/6** IDs on the attached receipt and exits 1. An ID-only view always lacks the exact text and byte ranges. To try a different public query, use `node proof.mjs map "PATHEXT shim"`. Avoid private text in shell history.

**Save full search ZIP** exports the selected full-search view as `display.json`. The first-receipt view is deliberately incomplete. Use **Check a ZIP against this search** with the original ZIP, or select the extracted evidence files together. The exercise editor stays separate. For the classroom reader’s prefix, use **Save reader ZIP** instead.

## Check your own host

Use only material you have permission to keep. Keep the input and output paths outside version control. These example names are relative to the working directory. Use a trusted local copy of the checker. Caller-redacted receipts still include the question, policy and principal. The evidence folder also contains the images and excerpts.

Creating a new capture with `save.mjs` requires the root install. Once you have it, you can check it on a separate machine with just Node.js and `review.mjs`. Replace `node receipt-map/check.mjs` in the examples below with `node review.mjs`.

1. At the trusted search boundary, save the exact `knolo_search` arguments and tool result. Send explicit image IDs and a positive integer limit. Keep the IDs in request order and the limit as sent. If the adapter applies a lower cap, [supply that cap separately](#when-the-host-caps-the-request). For example, `{"query":"CRLF fixtures","imageIds":["trialatlas","skills"],"limit":3}`. Supply either the MCP result containing `structuredContent` or that v1 body directly. When both content forms are present they must agree.
2. Before audit rotation, [export each receipt](https://github.com/HiveForensics-AI/knolo-core/blob/978831c6cb32f3da5c7cd81d7ba4c0d2cb44da7b/docs/guides/receipt-bundle.md) with `--redact`. Keep the matching V5 files, including every zero-hit source. List the image and export pairs in response order.
3. Save the [actual outgoing data](#display-format) independently, here as `outgoing.json`. Suppose the host promised the first two rows across all images. Use a new private directory for each capture.

```sh
node receipt-map/save.mjs --display outgoing.json --top 2 request.json response.json review atlas.v5 atlas.json windows.v5 windows.json
```

The command verifies the original search, preserves the exact outgoing bytes as `display.json`, and writes `review/delivery.zip`. It prints the capture digest and a reference of the form `delivery:2:DIGEST`. Without `--top`, the reference requests `all`. **A successful save can contain an incorrect handoff.** Keep the real error for diagnosis.

4. Retain the reference independently at the trusted boundary. Send the ZIP only to an authorized recipient. The reader can [open the ZIP in a browser](https://turn-the-sheet.frankpistachio8.chatgpt.site/receipts/#audit-en) or replace `REFERENCE` with that full code.

```sh
node review.mjs review/delivery.zip REFERENCE
```

If the display was missing a source, two rows can agree while the overall check still fails. Inspect `sources` for a position with `attached: false`. Keep every source in the original order, including those with zero hits.

**Have a capture before the host renders?** The previous two-step flow is still available. Omit `--display` to save just a capture and its evidence. No delivery ZIP is created. Compare the real display once it exists.

```sh
node receipt-map/save.mjs request.json response.json review atlas.v5 atlas.json windows.v5 windows.json
node receipt-map/check.mjs review DIGEST --display outgoing.json --top 2
```

Both flows write `paired.json` for self-testing. Reconstructing the host’s outgoing data from that file would hide omissions or edits. The command-line delivery ZIP leaves it out.

### When the host caps the request

A search can request seven hits per source while the host allows two. Both the [MCP server](https://github.com/HiveForensics-AI/knolo-core/blob/978831c6cb32f3da5c7cd81d7ba4c0d2cb44da7b/packages/mcp/src/tools.ts#L118-L130) and the [OpenAI Agents adapter](https://github.com/HiveForensics-AI/knolo-core/blob/978831c6cb32f3da5c7cd81d7ba4c0d2cb44da7b/packages/openai-agents/src/index.ts#L217-L234) can apply `maxHits` before calling the search service. The receipt records the limit that reached the service.

Keep `"limit": 7` in the original request. If the configuration you used specified `maxHits: 2`, provide it at capture time. Pass the exported files in response order.

```sh
node receipt-map/save.mjs --max-hits 2 request.json response.json review atlas.v5 atlas.json windows.v5 windows.json
node receipt-map/check.mjs review DIGEST --display display.json --top 3
```

Here `--top 3` means the recipient was promised the first three results **across** the sources. The search limit is two **per source**. The recipient still needs both source entries, even if every visible row comes from one image.

- Without `--max-hits`, every plan limit must match the request. A mismatch stops the capture before writing.
- With the option, the checker expects the smaller of the request and the supplied cap in every receipt, including zero-hit sources. It saves these two inputs in a version 2 capture. Both the CLI and **Check my files** recalculate the limit and report `requested`, `maxHits` and `perSource`. Keep the digest separately as above. The new checker also reads version 1 captures.
- Use the trusted configuration at search time. The receipts cannot tell you what the original request or configured maximum was. Never infer either from the hit count. For direct Tools calls, stay within the service’s allowed range.

### Display format

Include exactly the fields below in `outgoing.json`. Preserve source order, global hit order and the original exclusive byte offsets. Project these fields from **the rows about to be sent**, including any changes made by the renderer. Query comparison uses NFKC normalization and folds whitespace. Excerpts must match exactly.

```js
const display = {
  query: outgoing.query,
  sources: outgoing.sources.map(({ imageId, receiptId }) => ({ imageId, receiptId })),
  rows: outgoing.rows.map(({ imageId, receiptId, objectId, start, end, excerpt }) =>
    ({ imageId, receiptId, objectId, start, end, excerpt }))
}
```

The checker reports counts, limits, positions and issue types. It omits queries, IDs and excerpts from diagnostics. Exit **0** means the agreed view matches. **1** means a display mismatch. **2** means the evidence, input format or invocation could not be checked. The older `{query, paths, receiptId}` form is diagnostic only. An object ID shared by two mounts is ambiguous.

The verifier accepts 1–8 V5 sources, limits from 1 to 1,000, at most 1,000 total hits and ordinary relevance-ranked chunk text searches with matching per-source limits. It expects exact UTF-8 excerpts starting at byte zero and an allowed, caller-redacted query receipt per image. Use UTF-8 JSON with unique keys and nonnegative safe integers. Each capture, display or export may be up to 4 MiB and each V5 file up to 16 MiB. Original Turn the Sheet ZIPs have a 16 MiB content budget. For repacked or larger material use extracted files. The browser accepts up to 32 MiB in one selection. Choose `capture.json`, `display.json`, and each numbered `pack-N.v5` and `receipt-N.json` together.

The trusted capture supplies cross-pack order, source membership and search identity. Retaining a digest alongside untrusted replacements gives no independent check. This tool cannot establish what appeared on screen, whether the host told the truth at capture time or whether an answer is correct.

### Rebuild and test

```sh
node --test receipt-map/map.test.mjs receipt-map/evidence.test.mjs receipt-map/save.test.mjs receipt-map/targets.test.mjs receipt-map/lesson.test.mjs
npm ci --prefix receiver --ignore-scripts --no-audit --no-fund
node receipt-map/build.mjs --check
```

Use all three locked installs for the build. With Playwright installed separately, run `node receipt-map/browser.cjs` to check ZIP downloads against the CLI. Set `CHROMIUM_PATH` to a local browser or `SHEET_BROWSER=firefox` for Playwright Firefox. See [the offline build notes](../LAB.md#rebuild-and-audit) for the shared adapter and licenses.
