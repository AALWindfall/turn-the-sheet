# Check the pack and a row independently

The [field guide](field-guide.md) contains six sections. Each section has a JSON example that can be checked as data without executing retrieved text. The only publisher input is that guide. The image uses the `files` scope. The [policy](policy.json) allows `box:reader` to query and read chunks.

## Reproduce locally

Run from a fresh copy. Keep the receipt JSON bytes intact. Git attributes preserve them on Windows.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run verify
npm run replay
```

The lockfile pins `@knolo/box` 0.1.2, `@knolo/cli` 6.2.11, `@knolo/core` 6.2.4, `@knolo/mcp` 0.2.4 and `@knolo/tools` 0.2.2. After installation the commands run locally. The proof script starts child processes with temporary working and home directories.

To inspect the order example alone, compare the following output to `order.verify` and `order.cite` in [evidence.json](evidence.json).

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify receipt-order.json --pack files.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite receipt-order.json --pack files.v5
```

| Fixed query | Saved receipt | Local example |
| --- | --- | --- |
| scan or punch log | [order](receipt-order.json) | Ask which end was recorded first |
| equal totals displaced mark | [offset](receipt-offset.json) | Locate one missing and one extra site |
| calibration strip | [test](receipt-test.json) | Separate four candidate layouts |
| symmetry method | [symmetry](receipt-symmetry.json) | Both full reflection and copying fit |
| bottom pair Unicode | [unicode](receipt-unicode.json) | Swap 7 and 8 along the bottom |
| blank advances width | [blank](receipt-blank.json) | Reject unequal row lengths |

### What the checks establish

1. **Integrity.** `verify` checks image bytes, state root, guide digest and policy, then runs the CLI verifier and citation tool on all six original bundles. The original, caller-redacted bundles retain each example query.
2. **Relevance.** [proof.mjs](proof.mjs) reads the returned object from the image. It checks the exact section, query and byte range, runs the embedded example through [slate.mjs](slate.mjs), then compares the outcome and CLI results with the recorded evidence. It tries the same six valid bundles against all five wrong cards each. The application rejects those 30 pairings. This is a check against a fixed answer key, with no general semantic scoring.
3. **Fresh run.** `replay` includes `verify`. A local consumer mounts the shipped image over stdio and exercises six fixed follow-up questions and two unrelated queries. Then Knolo Box builds and exports a fresh image. The script calls `knolo_status`, `knolo_verify`, `knolo_search` and `knolo_get`, exports search receipts with `--redact`, and verifies and cites them. The image digest, state root, selected object IDs and probe results must repeat. Timings, receipt IDs and bundle hashes may change.

To keep the newly generated evidence, run `node proof.mjs record fresh-evidence` with a new directory name. The upstream workflows are [sharing a pack](https://github.com/HiveForensics-AI/knolo-core/blob/HEAD/docs/guides/pack-share-mount.md) and [portable receipts](https://github.com/HiveForensics-AI/knolo-core/blob/HEAD/docs/guides/receipt-bundle.md).

## Use a different row

Pass a single JSON object on standard input. In a POSIX shell, run

```sh
echo '{"front":"1 24 0 145","back":"4 15 0 124","order":"unknown","dots":6}' | node proof.mjs decide
```

In PowerShell, run

```powershell
'{"front":"1 24 0 145","back":"4 15 0 124","order":"unknown","dots":6}' | node proof.mjs decide
```

Choose `scan`, `punch` or `unknown` and 6 or 8 dots. Use increasing digits once each, one space between cells and `0` for an explicit blank. A contiguous Unicode row uses U+2800 for blanks. Each face uses the pairs 1–4, 2–5, 3–6 and optionally 7–8. The numbers on the back describe viewed sites. Individual stylus taps are outside this format.

`decide` also accepts the browser's `sheet-check.json` (UTF-8, up to 512 KiB). It first recomputes the complete comparison. An inconsistent report or malformed row exits with code 2. A valid comparison, including an unresolved order or a mismatch, prints a JSON object with the row result and relevant guide citations.

- `rechecked` is true when a saved report agreed with a fresh calculation. Replacing both inputs and results consistently could still pass.
- Each difference gives one-based `inputCell`, `backCell`, `backSite`, `frontCell` and `frontDot`. The face indices start at the left. The input index follows the recording order.
- `askOrder` means one interpretation matches. `either` means both match. `neither` means both fail. A declared order gives `match` or `different`.
- The saved Knolo receipts cover guide searches. They cannot establish the source of the input, the recording order or the physical result. Custom rows stay in the local comparison process.

## Mount the shipped image

For a stdio host, run `node proof.mjs mount .sheet-mount` once. It verifies the shipped evidence and writes an absolute-path config in a new local directory. Use the printed path in place of `CONFIG` below.

```sh
node node_modules/@knolo/mcp/bin/knolo-mcp.mjs --config CONFIG
```

Use `knolo_search` with `{"imageIds":["slate"],"query":"scan or punch log","limit":1}`. Use the returned `objectId`, `imageId` and `stateRoot` with `knolo_get` to read the full card. The generated directory contains local paths and audit records of queries. Keep it local. This command does not change host settings.

## Independent checks

- `npm test` runs 14 tests, including a horizontal grid reflection of every ordered cell pair in each mode, 140 single-site changes across both recording orders, saved-report mutations and agreement between the HTML and shipped sources.
- `python reference.py` requires Python 3 and Node on PATH. It uses Unicode character names and a separate grid calculation. Optionally pass the path to the official [Unicode 17 UnicodeData.txt](https://www.unicode.org/Public/17.0.0/ucd/UnicodeData.txt) as the first argument. All 256 character names were checked in the reference run.
- With Playwright available, run `node browser-check.cjs` for the optional offline browser smoke test. Point `CHROMIUM_PATH` at an installed Chromium browser or use the Playwright Chromium installation. The test covers both languages, keyboard movement, report import/export, a 64-cell row and five widths. It requires no logged-in profile.

| Grid | Ordered pairs | One distinct layout | Two | Four |
| --- | ---: | ---: | ---: | ---: |
| Six dots | 4,096 | 8 | 168 | 3,920 |
| Eight dots | 65,536 | 16 | 720 | 64,800 |

These are exhaustive counts for two-cell strips in the four-layout model. They say nothing about how often people make a mistake. A one-cell strip cannot test reversal, and an unmarked strip cannot test a column swap. Two cells with one mark suffice for both.

