# The missing brace

One hit, two valid search receipts, two different decisions. [Save the HTML](Check-the-rule.html) with **Download raw file** and open it locally. It includes the image, three caller-redacted bundles and Knolo Core 6.2.4. No network, account or package install is needed to use it.

The [reviewed receipt](../receipt-spots.json) identifies the card and records the returned byte range. The card itself is in [files.v5](../files.v5). Its 163-byte JSON rule starts at UTF-8 byte 1037 and ends at 1200. See **Paired observation** in the [source guide](../field-guide.md). The range `[1037, 1200)` counts from zero and excludes the end. The question was `paired observation` in all three searches.

| Required text | [First search](current.json) | [Retest](retest.json) |
| --- | ---: | ---: |
| Recorded excerpt | 1,199 bytes | 1,200 bytes |
| Rule | 162 / 163 | 163 / 163 |
| Closing braces in the rule | 1 | 2 |
| Where to check the back of the sheet | Withhold | Upper left of cells 1 and 4 |
| Bytes missing from the full card | 147 | 146 |

Only the excerpt recorded in each receipt enters the sample parser. The dashed brace marks the missing byte. The page never fills it in. Switch to **Whole card** to change the requirement while keeping the evidence fixed. Tab past the two requirement buttons to read the result, including the positions for this simulated exercise.

## Check the same files yourself

To choose the exact occurrence without entering UTF-8 positions by hand, try [Select a passage](SELECT.md). It also includes a log with the same sentence in two different handovers.

1. Open **View pins and evidence**. Save the image and three receipts. Also save `review.cite.json` to try the optional check. Under **Check my files**, choose `files.v5`, `receipt-spots.json` as the reviewed receipt and `retest.json` as the new one.
2. **Check all passages** reports 1,200 / 1,346. Set entry 1, start 1037, end 1200. **Check range** reports 163 / 163.
3. Replace only the new receipt with `current.json`. Check all passages again and select the same range. It now reports 162 / 163. Using the short receipt as your reference would test a different requirement.

### Which file was reviewed?

Under **Match a saved citation**, choose `review.cite.json` and check again. The reviewed file matches. Leave the citation selected and change the **reviewed receipt** to `current.json`. Both searches can still verify on their own. The check stops before comparing passages or preparing an MCP request because the approved file was different.

This sample uses the `spots.cite` object from the [previous edition](https://github.com/AALWindfall/turn-the-sheet/blob/7f1220eee1f907c0070f01b933d0836f775d79dc/evidence.json). For a real handoff, get the `knolo receipt cite` JSON from your own review or another independent, trusted source. Select that one object, up to 16 KiB. A newly generated citation for the file you just received cannot tell you whether someone approved it earlier.

The reviewed file's exact digest, the image digest, the state root and any publisher reference must agree. You can reformat the citation. Changing a newline in the receipt will break the match. Removing the citation clears the result. Check again to compare coverage without that requirement.

### Limits and privacy

For your own checks, use a trusted V5 image (up to 8 MiB) and two permitted, caller-redacted query bundles (up to 1 MiB and 1,000 returned entries each). If you use no citation file, compare the displayed hashes with your independently approved records. **A redacted bundle still contains its question.** Each local worker has a 20-second timeout. Changing a file clears the report immediately. If a check is still running, only the newest request waits for it. The page shows identifiers, hashes and intervals for custom files and displays rule text only for the built-in sample.

The image, optional publisher reference, principal, policy and mount name must agree. Each required range must fit inside one excerpt from the same object. The best overlap is shown for a short match. Only ranges on UTF-8 character boundaries can be selected. Positions refer to the new receipt's excerpt list. Check whether the IDs repeat or the question changed. A covered range alone cannot show that a new search ran, a client received those bytes, a claim is true or a person inspected the paper.

## Reproduce the replay

Run these commands from the **Turn the Sheet repository root**, with Node 22.13+ and npm. No checkout of the Knolo repository is needed for the replay.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node --test receiver/check.test.mjs
```

The tests also run the published CLI's `receipt verify` and `receipt cite` and compare both results with [evidence.json](evidence.json). To check the intervals separately, run each line on its own. Expected exits are **1, 0, 1**. Exit 2 indicates a problem with the inputs or invocation.

```sh
node proof.mjs coverage files.v5 receipt-spots.json receiver/current.json 1 1037 1200
node proof.mjs coverage files.v5 receipt-spots.json receiver/retest.json 1 1037 1200
node proof.mjs coverage files.v5 receipt-spots.json receiver/retest.json
```

## Run the live test

This optional test uses the implementation proposed in [Knolo #4170](https://github.com/HiveForensics-AI/knolo-core/pull/4170). It executes code from a local checkout. Review the [pinned source](https://github.com/AALWindfall/knolo-core/tree/efb65dbafb479d32a0307f6a24026737ea29fa1f) first. Use that exact tree in a sibling directory called `knolo-core`. In **that** directory run the following.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
node examples/search-preflight/windows.mjs
```

Back in **Turn the Sheet**, after the root install, run the following. Use a fresh directory for the saved files. If you rename `sheet-evidence-live`, change it in both commands. For a temporary test, omit `--save sheet-evidence-live` and skip the second command.

```sh
node receiver/live.mjs ../knolo-core mcp --save sheet-evidence-live
node proof.mjs coverage files.v5 receipt-spots.json sheet-evidence-live/retest.json 1 1037 1200
```

The first command runs a regression test. A successful test reproduces the failure and the recovery. The second checks the new export with the existing `proof.mjs coverage` command. You can also put the new `current.json` or `retest.json` into the offline page. Random receipt IDs and hashes will differ from the saved example.

**One rule.** The test uses [review.json](review.json), a single static mount called `slate`, the [pack pin](../pin.json), the [reader policy](../policy.json) and principal `box:reader`. The first configuration deliberately allows only one hit and 1,199 bytes per excerpt. The review permits testing up to 1,600. A fresh search confirms 1,200 works. The test repeats the page's two draft checks with probing off.

**Three rules.** A different test keeps three questions fixed. It asks for [the earlier natural-language query](../study/tools-0.2.2.json), [a cross-check](../receipt-cross.json) and [a drift check](../receipt-drift.json). The first rule now ranks second. If the application requires rank 1, the test refuses to recommend a larger budget.

| Host hits | Bytes per excerpt | Still needed by the parser | Total excerpt bytes |
| ---: | ---: | --- | ---: |
| 1 | 1,199 | First rule absent, cross-check short by 19 | 3,597 |
| 2 | 1,199 | 1 + 19 bytes | 4,796 |
| 2 | 1,200 | 18 bytes | 4,800 |
| 2 | 1,217 | 1 byte | 4,853 |
| 2 | 1,218 | All 534 bytes available | 4,856 |

Each row uses **three fresh searches**. Counts exclude calibration and protocol overhead. The last row costs 1,259 more excerpt bytes than the first. No `knolo_get` calls or replacement questions are used. The receiver checks the actual responses against fresh exports and the pinned bytes. It rejects an edited response even when the export verifies. Only the complete set reaches the simulated exercise. Starting one cell late stops the comparison at cell 1, site 4. A complete reversal can still pass.

With `--save`, the new directory also contains the final three redacted search exports (`primary.json`, `cross.json`, `drift.json`) and `report.json` with all five bundle hashes. For the other adapters replace `mcp` with `ai-sdk`, `mastra` or `openai-agents` and use a fresh directory. MCP uses a local in-memory client and server. The other adapters call the local tool directly. All four share Knolo Tools. No model is involved.

## Use your own approved search

**Prepare a live MCP check** exports a draft `check.json` for ordered prefix excerpts from ordinary text searches. It carries the reviewed mount name, bundle hash, recorded limit and any selected range. Without a selected range it requests all reviewed excerpts. It includes no query text, rank requirement, policy, paths or permission to probe.

Review the draft against your trusted citation and local settings. Run the [preflight CLI](https://github.com/AALWindfall/knolo-core/blob/efb65dbafb479d32a0307f6a24026737ea29fa1f/examples/search-preflight/README.md#gate-a-real-configuration) separately using your own trusted single-mount config and reviewed bundle. The CLI exits 1 if the current response fails, even if an explicitly allowed probe later identifies a fix. It checks delivery against the image pin. Its new exports omit optional publisher labels. The offline comparison will stop if just one receipt includes such a label.

## Rebuild the page

The root install supplies the pinned runtime. The optional second install adds only the build tool. Run from the Turn the Sheet root.

```sh
npm ci --prefix receiver --ignore-scripts --no-audit --no-fund
node receiver/build.mjs --check
```

Omit `--check` to regenerate the HTML. [Source notices](NOTICE) and license texts are also included in the file.

[Back to the worksheet](../README.md) · [Apache-2.0](../LICENSE)
