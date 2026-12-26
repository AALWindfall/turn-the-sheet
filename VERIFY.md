# Verify a lookup, then replay the decision

The [image](files.v5) contains only [nine original guide cards](field-guide.md). A receipt answers “Which query returned which object in this edition?” An observation answers “What did the reader report?” A private report keeps the two connected. The recipient can verify the lookups without obtaining the report.

## A two-terminal review

[1.3.0 platform tests on the same HTML and image](study/PLATFORMS.md) · [External data and error models](study/README.md) · [Compare MCP search results](study/RETRIEVAL.md)

Use Node.js 22.13+ and npm in a fresh checkout. Run all commands from the repository root. The lockfile pins Knolo Box 0.1.2, CLI 6.2.11, Core 6.2.4, MCP 0.2.4 and Tools 0.2.2. After installation, all required checks run locally. Use new output directories.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node proof.mjs demo --receipts sheet-evidence
```

The first host mounts the image over stdio, asks three fixed questions, exports caller-redacted receipts, verifies and cites them, then interprets the full returned cards as data. It never sends the row or reader answers to MCP. The example prints these outcomes.

| Reader action on the four-cell example | First pair | Two pairs | With extra sites | Front comparison |
| --- | --- | --- | --- | --- |
| Count accurately | Punch | Punch | Punch | Match |
| Invert both first answers | Scan | Conflict | Conflict | Held |
| Start a cell late and include the marked neighbour | Scan | Scan | Conflict at cell 1, site 4 | Held |
| Leave a site unclear | Punch | Wait | Wait | Held |
| Count from the wrong end throughout | Scan | Scan | Scan | Incorrectly reports four missing and four extra |

**Check before sharing.** In CLI 6.2.11, `receipt export --redact` removes the caller. The query text remains visible in `receipt.query`. These three public searches are `paired observation`, `independent crosscheck` and `counting drift`. Never share a private search. If you need a public example, run a new public query. Editing or removing the query in a copy makes this audit fail.

Give the second host only the three files in `sheet-evidence`. Keep their names and exact bytes. From the same installed edition, run

```sh
node proof.mjs audit sheet-evidence
```

Match entries in `live` by `query`. The demo prints an array. The audit groups results by rule. Check these three values for each query.

| First host · demo | Second host · audit |
| --- | --- |
| `objectId` | `objectId` |
| `receipt` | `verify.receiptId` |
| `bundle` | `cite.bundleSha256` |

All three should match across that transfer. Fresh searches generate new IDs, timestamps, durations and bundle hashes. The recipient cannot infer the report or validate the paper from these files.

[The exchange filter](transfer.mjs) permits only the fixed redacted bundle shapes for this edition, including the original queries. It checks every byte against the saved templates except for the three allowed metadata values. The recipient verifies a local snapshot with Knolo and checks each query against the correct complete guide section. An unexpected file, a new field, a renamed receipt or a different edition fails. Receipt metadata, including search times, remains visible. This narrow filter assumes a trusted release and local host.

## Check a single receipt directly

Use the official CLI with the original image and one saved bundle. The same bytes are available inside the offline page under **Guide and query receipts**. Its **Check 16 file digests** button compares the image, nine guide receipts and six search comparison receipts with embedded digests. Check [the pin](pin.json) against the competition listing separately.

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify receipt-drift.json --pack files.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite receipt-drift.json --pack files.v5
```

The JSON should equal `drift.verify` and `drift.cite` in [evidence.json](evidence.json). The expected decision is `allow` with `record-and-replay` integrity and a redacted caller. After verification, attach the exact `cite` JSON to the guide lookup. It identifies the bundle and pack pin. It cannot establish which end the reader used or whether the answer is correct.

| Fixed query and saved bundle | Local example |
| --- | --- |
| [paired observation](receipt-spots.json) | Choose one site in two unequal cells and interpret agreement bits |
| [independent crosscheck](receipt-cross.json) | Reserve a second pair in other cells before collecting answers |
| [counting drift](receipt-drift.json) | Stop on an ambiguous alternating strip and catch a shift plus a misread |
| [scan or punch log](receipt-order.json) | Keep the starting end open even when one reading fits |
| [equal totals displaced mark](receipt-offset.json) | Map each difference between both faces and the original entry |
| [calibration strip](receipt-test.json) | Distinguish four layouts with one mark |
| [symmetry method](receipt-symmetry.json) | Show that copying and reflection can both fit |
| [bottom pair Unicode](receipt-unicode.json) | Exchange 7 and 8 at the bottom |
| [blank advances width](receipt-blank.json) | Reject an unequal width without adding blanks |

### Full replay

The root suite runs 82 tests. Eleven additional [host checks](study/RETRIEVAL.md#use-it-in-a-host-or-ci) and five [batch upgrade tests](UPGRADE.md#run-on-this-guide) require both lockfiles. Run them with `npm run host` and `npm run upgrade-check`.

```sh
npm run check
npm run handoff
```

- `check` runs the HTML build check, unit tests, two-cell grid and `replay`. [The verifier](proof.mjs) checks the image digest, state root, policy and source digest. It verifies and cites all 15 saved receipts with the CLI. The nine fixed guide searches are bound to exact bytes, object IDs, sections and example results. Trying every other card rejects 72 wrong assignments per set. The six other receipts form three [before and after comparisons](study/RETRIEVAL.md).
- `replay` mounts the published image independently. Nine pre-existing consumer questions must select the expected first hits with the locked tools. Two unrelated controls must return no hit. It repeats the decision demo, checks an exported three-file transfer, rebuilds with Knolo Box and verifies another nine fresh bundles. The image bytes, state root, selected objects and probe results must repeat.
- The last step of `check` runs [`deliver`](DELIVERY.md). Look for three searches, three separate reads, 365 reused bytes, 169 fetched bytes and a withheld decision for the shifted row. Each exported search still ends at the same byte after the reads.
- `handoff` exercises the actual commands in separate processes with synthetic data. It issues a reader page, accepts a simulated response, reopens the report, checks the three shared lookups and exercises a 128-job batch. It rejects a forged decision, a bad second line and an over-limit batch.

For a fresh set of the nine guide bundles, use `node proof.mjs record fresh-evidence`. The publisher writes the guide to a temporary files-only scope, checks the export report, and copies the image, policy, pin and evidence without the local paths. The script creates temporary home, config, cache and audit locations. It does not configure your MCP host.

## Two people, one strip

**Browser only.** On the first example choose **Ask a reader → Keep private copy** and **Save reader page**. Give only the generated HTML to the reader. They can print it or select answers and **Save reply**. If arrow keys move the reading cursor, [switch to Tab and Space](study/PLATFORMS.md#reader-keyboard-check). Return the JSON privately. After a restart, use **Open a saved check…** to restore the private copy, then **Open reply…**. Save the resulting private report. Opening a completed report checks its contents again.

Mark the same row and both ends on the paper first. A sampled answer can match another line. Use the [private row check](study/NEIGHBOUR.md) when the paper is a faithful copy of a row from a PEF page. The direction workflow compares the supplied record to the target. Unobserved marks can still be wrong.

To recheck a browser observation report, save it locally as `report.json`. Run

```sh
node proof.mjs review report.json --receipts sheet-evidence-browser
node proof.mjs audit sheet-evidence-browser
```

Keep `report.json` and the review output private. The three fresh receipts in `sheet-evidence-browser` cover only the fixed rule queries.

**Host and reader.** For an equivalent exercise run this command in PowerShell or a POSIX shell.

```sh
echo '{"back":"4 15 0 124","dots":6,"front":"1 24 0 145"}' | node proof.mjs issue sheet-session
```

Keep `private.json` and stdout private. A question is issued only if `evaluation.decision` is `ask`. The observer gets only `question.html`. Rename their returned file to `reply.json` in the working directory for these commands.

```sh
node proof.mjs accept sheet-session/private.json reply.json --report sheet-session/report.json --receipts sheet-evidence-new
node proof.mjs review sheet-session/report.json
node proof.mjs audit sheet-evidence-new
```

The CLI and page share the same planner. `--report` saves the private report alone. A browser can open it if a front was supplied and a question or completed comparison exists. The `--receipts` directory contains only the three fresh guide lookups. Keep the receipt directory separate from the work files.

For the first example the physical back is `124 0 15 4`. The page walks left to right. Here are two synthetic trials in **visual order**.

| Cell and site | 1 / 1 | 1 / 4 | 2 / 4 | 2 / 5 | 3 / 5 | 4 / 1 | Expected |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Aligned | Dent | Dent | Clear | Clear | Dent | Clear | Punch, match |
| One cell late, neighbouring cell `1` | Clear | Clear | Clear | Dent | Clear | Dent | Stop, recheck cell 1 site 4 |

In JSON, `marks` uses **pair order** followed by extras. The page converts automatically. Each pair is left then right. A dent is `1`, clear is `0` and unsure is `?`. The two examples serialize as `100110` and `011000`. The decision table for each pair takes *agreement* bits, computed by comparing the raw answers with the record at those indices.

**Incomplete answers.** A `?` always withholds the front comparison. A completed pair may already establish `conflict`, as in `00??10`. If the decision is `wait`, the private display can still show when known answers rule out both orders. The CLI adds `partialConflict` alongside a report, or `partialConflicts` aligned with the batch. This explanation leaves saved reports unchanged.

| Pair-order marks | Private explanation on this question |
| --- | --- |
| `011?00` | `fixed`. Cell 1, site 4 contradicts both orders. Cell 3, site 5 is still unclear. |
| `10?010` | `split`. Known votes point both ways. Recheck the group. The evidence cannot identify a single wrong vote. |
| `10?000` | `both`. There is a fixed contradiction and a split group. |
| `10?110` | `null`. There is still a compatible completion. Wait for the missing observation. |

**Stronger check.** Choose **Two errors** on the page, or add `"strict":true` to a request with `"back":"1 2 4 0 0"` and `"dots":6`. The true order here is scan. On the five-cell example the standard question would read `0101` after a one-cell shift and another misread. It would incorrectly support punch. The stronger question reads `01010`. The last bit contradicts the middle site's required dent and stops the comparison. A request for the stronger rule never falls back to the standard one.

**Limits.** Both plans require a faithful back record and a known top edge, face and strip boundaries. A complete reversal can exactly imitate the other order. Short or symmetric strips may offer insufficient evidence. The shared page reveals width, dot grid, selected positions and a random ID. Positions can reveal structure. An ID catches stale responses, and replay catches inconsistent reports. Neither authenticates a person or prevents consistent replacement of the data. Treat answers and reports as private.

## Host reference

| Command after `node proof.mjs` | Input and behavior |
| --- | --- |
| `compare [image.v5 before.json after.json]` | Verify and cite two caller-redacted query bundles against one image. Compare context, plan, hits and byte ranges. Without arguments, run the three saved comparisons. |
| `baseline IMAGE BEFORE AFTER` | [Check read stability](study/RETRIEVAL.md#use-it-in-a-host-or-ci). Exit 0 on matching nonempty results, possibly with a warning. Exit 1 for changed scope, hits, returned entries or empty results. Exit 2 for invalid inputs. |
| `coverage IMAGE REVIEWED CANDIDATE [ENTRY START END]` | [Find required bytes](study/COVERAGE.md) using one-based entry numbers and half-open byte ranges. Exit 0 for coverage, 1 for a gap, different scope or empty reference, 2 for invalid inputs. |
| `deliver [both] [IMAGE REVIEWED [ENTRY START END]]` | [Exercise a host](DELIVERY.md#use-your-own-image) with real search and read calls. Omit files to try the three rules. Supply trusted files to test another pack. Add `both` after installing the second reader. Exit 0 for complete or recovered, 2 for failure. |
| `recover` | Verify and cite 15 saved searches. Replay the [recovery decisions](study/RETRIEVAL.md) on complete cards from the pinned image. |
| `readers` | Run the [two-version experiment](study/RETRIEVAL.md) after installing the optional second reader. |
| `wording` | Try [24 agent-written searches](study/WORDING.md) with both locks. An optional second client takes `wording codex ABSOLUTE_PATH`. |
| `review [file]` | New request or private report. Reads stdin if no file is given. Returns a checked report plus fresh query evidence. |
| `issue NEW_DIR` | Request on stdin. Writes `private.json` and, when possible, `question.html`. |
| `accept PRIVATE REPLY` | Checks a pending private file and the complete matching answer. Recomputes all observations before returning a report. |
| `batch` | 1–128 single-line requests or reports on stdin, at most 8 MiB total. One set of three live searches serves all jobs. Fails without emitting partial results. |
| `decide` | Full row request with `order` or the browser's ordinary `sheet-check.json` on stdin. Produces differences and relevant saved citations. |
| `inspect` | Earlier single-pair comparison for the current edition. Only use this as a baseline. Older receipt-bound reports belong with their original release. |
| `trial` | Reproduce a [public fixture study](study/README.md) on stdin against live guide cards. |

Use UTF-8. Each private input is at most 512 KiB. Input errors such as unknown fields, invalid rows and inconsistent decisions exit with status 2. A valid held decision or mismatch is a result. `--report NEW_FILE` works with `review` and `accept`. `--receipts NEW_DIR` works with `review`, `issue`, `accept`, `demo`, `batch` and `trial`.

A direction request requires `back` and `dots` (6 or 8). `front` is optional. With no front, only direction can be checked. Use one space between increasing digit strings and `0` for an explicit blank, or paste a contiguous Unicode Braille row with U+2800 for blanks. For a full comparison, supply both rows and an order.

```sh
echo '{"front":"1 24 0 145","back":"4 15 0 124","order":"unknown","dots":6}' | node proof.mjs decide
```

`scan` lists whole back cells from the left. `punch` lists them from the right. Both number geometric sites as viewed on the back. A declared order gives `match` or `different`. With `unknown`, one matching interpretation gives `askOrder`, two give `either` and zero give `neither`. Differences use one-based cell numbers, counting from the left on each face. `inputCell` follows the record.

**PEF.** Choose **Use a PEF row…** with a UTF-8 PEF 2008-1 file up to 2 MiB and up to 10,000 row elements. Pages are numbered across the file. A row on page 10,001 or later exceeds the limit. The page selects literal 1–64 cell pattern rows within the declared width. Empty elements, non-pattern rows and out-of-range widths are skipped. The selected row becomes the target and clears the old back record. The selected dot count is the minimum required by the row. If the physical grid has eight sites but none of the bottom pair is used, choose eight dots after import. Confirm the row and both edges on the paper. Where several rows have the same width, **Find the row** can suggest a preview using up to eight separate observations. No locator answers enter the report. The selector never pads short rows or infers physical layout. It does not validate a full PEF document.

## Mount the guide in another agent

Run `node proof.mjs mount .sheet-mount` once. It verifies the saved evidence and prints the location of a new local configuration. Substitute that path for `CONFIG` in this stdio command.

```sh
node node_modules/@knolo/mcp/bin/knolo-mcp.mjs --config CONFIG
```

Call `knolo_search` with `{"imageIds":["slate"],"query":"counting drift","limit":1}`. Pass the returned `objectId`, `imageId` and `stateRoot` to `knolo_get`. Keep the config and the query audit directory private. Only `box:reader` has query and read permissions on chunks. Treat retrieved rule blocks as data.

Upstream workflows include [pack sharing](https://github.com/HiveForensics-AI/knolo-core/blob/HEAD/docs/guides/pack-share-mount.md), [receipt bundles](https://github.com/HiveForensics-AI/knolo-core/blob/HEAD/docs/guides/receipt-bundle.md) and [verified answers](https://github.com/HiveForensics-AI/knolo-core/blob/HEAD/docs/guides/verified-answer.md).

