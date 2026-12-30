# Receipt map

**[Try the two-source check](https://turn-the-sheet.frankpistachio8.chatgpt.site/receipts/)** · [Offline HTML](../Receipt-map.html) · [The original worksheet](../README.md#why-one-byte-matters) · [Credits](../NOTICE)

A local Knolo search returns one receipt per image. A host can show a correct excerpt and attach another image's perfectly valid receipt. Receipt map compares the **last JSON sent by a host** with the original search and its exports. A second check shows whether a reader with a fixed limit would reach a required passage.

[![Three Windows results paired with a zero-hit TrialAtlas receipt. Attach both receipts to cover all three.](../receipt-map.png)](https://turn-the-sheet.frankpistachio8.chatgpt.site/receipts/)

**Want to check just one quote?** Expand a hit and choose **Save this hit + receipt**. The ZIP includes your query, the original search hit, the matching source and its own export. Open [Quote check](../quote/README.md#check-your-own-output) to compare those three files. The saved hit comes from the search, before any edits to the simulated display.

| Try this in the page | What to look for |
| --- | --- |
| CRLF → Attach both receipts | All three Windows hits are absent from TrialAtlas's zero-hit receipt. Open any row and compare the receipt IDs. |
| Try mixed hits → Show required text | All six rows match. With a two-hit budget, the reader misses the 201-byte passage at #4. Search Windows alone to move it to #1. |
| Worksheet → swap the order | The 163-byte rule moves from #4 to #2. Keep the order and try the Windows task. Its target is now late. |
| Zero hits / Aliases | Even an empty source needs a receipt. Two names for the same image can return identical object IDs. |
| Edit a row | Change one character or remove one receipt. The checker identifies the first affected row or the missing source list. |

The page runs Tools 0.2.5 with an in-memory adapter. It simulates the three host outputs and uses CLI 6.2.11 to check fresh exports. The three reading targets are pinned in [the Windows plan](../windows-questions.json) and [the worksheet plan](../questions.json). Custom questions have no assumed target.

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

In the page, **Save this search** exports the selected view as `display.json`. The initial view is deliberately incomplete. Unzip the archive and select the extracted evidence files in **Check my files**. Use the digest retained before the handoff. The exercise editor stays separate from the ZIP.

## Check your own host

Use only material you have permission to keep. Keep the input and output paths outside version control. These example names are relative to the working directory. Use a trusted local copy of the checker. Caller-redacted receipts still include the question, policy and principal. The evidence folder also contains the images and excerpts.

1. At the trusted search boundary, save the exact `knolo_search` arguments and tool result. Use explicit image IDs in request order and the effective per-image limit. For example, `{"query":"CRLF fixtures","imageIds":["trialatlas","skills"],"limit":3}`. Supply either the MCP result containing `structuredContent` or that v1 body directly. When both content forms are present they must agree.
2. Before audit rotation, [export each receipt](https://github.com/HiveForensics-AI/knolo-core/blob/978831c6cb32f3da5c7cd81d7ba4c0d2cb44da7b/docs/guides/receipt-bundle.md) with `--redact`. Keep the matching V5 files, including every zero-hit source. List the image and export pairs in response order. For two sources, run

```sh
node receipt-map/save.mjs request.json response.json review atlas.v5 atlas.json windows.v5 windows.json
```

3. Keep the printed digest **independently**. Use a new directory for each capture. The generated `paired.json` is a reference for self-testing. Save the actual final outgoing data separately as `display.json`. Reconstructing it from the original search would hide any mistakes made by the host.
4. Compare that final handoff. For a host contract that explicitly limits the view to the first two hits, add `--top 2`. The limit applies to the global prefix. Every source must still appear.

```sh
node receipt-map/check.mjs review DIGEST --display display.json
```

### Display format

Include exactly the fields below. Preserve source order, global hit order and the original exclusive byte offsets. Project these fields from **the rows about to be sent**, including any changes made by the renderer. Query comparison uses NFKC normalization and folds whitespace. Excerpts must match exactly.

```js
const display = {
  query: outgoing.query,
  sources: outgoing.sources.map(({ imageId, receiptId }) => ({ imageId, receiptId })),
  rows: outgoing.rows.map(({ imageId, receiptId, objectId, start, end, excerpt }) =>
    ({ imageId, receiptId, objectId, start, end, excerpt }))
}
```

The checker reports counts, positions and issue types. It omits queries, IDs and excerpts from diagnostics. Exit **0** means the agreed view matches. **1** means a display mismatch. **2** means the evidence, input format or invocation could not be checked. The older `{query, paths, receiptId}` form is diagnostic only. An object ID shared by two mounts is ambiguous.

The verifier accepts 1–8 V5 sources, at most 1,000 total hits and ordinary relevance-ranked chunk text searches with matching per-source limits. It expects exact UTF-8 excerpts starting at byte zero and an allowed, caller-redacted query receipt per image. Use UTF-8 JSON with unique keys and nonnegative safe integers. Each capture, display or export may be up to 4 MiB and each V5 file up to 16 MiB. The browser accepts 32 MiB in total. Choose `capture.json`, `display.json`, and each numbered `pack-N.v5` and `receipt-N.json` together.

The trusted capture supplies cross-pack order, source membership and search identity. Retaining a digest alongside untrusted replacements gives no independent check. This tool cannot establish what appeared on screen, whether the host told the truth at capture time or whether an answer is correct.

### Rebuild and test

```sh
node --test receipt-map/map.test.mjs receipt-map/evidence.test.mjs receipt-map/save.test.mjs receipt-map/targets.test.mjs
npm ci --prefix receiver --ignore-scripts --no-audit --no-fund
node receipt-map/build.mjs --check
```

Use all three locked installs for the build. With Playwright installed separately, run `node receipt-map/browser.cjs` to check ZIP downloads against the CLI. Set `CHROMIUM_PATH` to a local browser or `SHEET_BROWSER=firefox` for Playwright Firefox. See [the offline build notes](../LAB.md#rebuild-and-audit) for the shared adapter and licenses.
