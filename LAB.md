# Run both readers and take the receipts with you

[Open the live test](https://turn-the-sheet.frankpistachio8.chatgpt.site/lab/) · [Download one offline file](https://github.com/AALWindfall/turn-the-sheet/raw/refs/heads/main/Search-lab.html) · [Project ZIP](https://github.com/AALWindfall/turn-the-sheet/archive/refs/heads/main.zip)

For a [two-pack test](https://turn-the-sheet.frankpistachio8.chatgpt.site/lab/#two-packs), choose **Two packs → Compare scopes**. The worksheet rule arrives whole at position 4, but the assistant reads only two hits. A second pack also answers a no-hit control. [Recheck both scopes in Node or use a real adapter](RECEIVE.md). For a single-image upgrade, try the following example.

**Can you tell which Windows instruction disappeared when both readers still pass two checks out of three?**

1. Leave **Windows CI** selected. Choose **Run both versions**. Expand *CRLF fixtures?* to see the missing 313-byte explanation. The other text question gained a passage. A no-hit control passed twice.
2. Choose **Rerun with top 2**. The missing explanation now arrives at rank 2. The new reader passes all three checks.
3. Change **Bytes per hit** to **312**. The explanation arrives, one byte short. Set **313** and run again. Both the rank and the length now meet the requirement. You can also change the latest acceptable rank to 1. The full text will then arrive too late.

打开网页，保留 Windows CI，点「运行两版检索」。两版都是 2/3，点开第一题可以看到，旧版返回了 313 字节的完整说明，新版换成了另一段。选「重新运行，取前 2 条」，再把每条上限从 312 改到 313。也可以换成自己的文件，先指定原文，核对计划，再做检索。

| First text check | New limit | Bytes per hit | Required bytes delivered | Rank |
| --- | ---: | ---: | ---: | ---: |
| Original limit | 1 | 640 | 0 / 313 | — |
| One more hit | 2 | 640 | 313 / 313 | 2 |
| Shorter excerpts | 2 | 312 | 312 / 313 | 2 |
| Exact boundary | 2 | 313 | 313 / 313 | 2 |

For the full three-question plan, 1 → 1 returns **718 B** on Tools 0.2.2 and **402 B** on 0.2.5. Moving the new reader to 2 returns **1,120 B** in total. The extra text buys one more passing question without losing a previous one. These totals include every hit. The fraction on a question measures only the required passage.

The question mark is deliberate. The upstream [Windows example](https://github.com/HiveForensics-AI/knolo-core/tree/386962ea771253944ed2f33ac99b098270770d76/examples/windows-node-ci-pack) uses `CRLF fixtures`. This [separate set](windows-questions.json) asks `CRLF fixtures?` and `Does Git change fixtures?`. The [50-question comparison](WINDOW.md) and [receipt replay](UPGRADE.md) use different material.

## Ask your own question

Use **Edit questions and passages** with either public example. For **My files**, open a trusted offline copy and select an authorized V5 image and its committed policy. Set the policy principal and a mount ID. A principal here is a local policy label. The tool cannot authenticate you or grant permission.

- Write the query and paste the exact text you need before searching. Require the whole chunk if the quote is only a locator. Otherwise only the quote must arrive. To choose one of several identical copies, supply adjoining text. Spaces, CRLF and Unicode composition matter. A quote cannot cross a chunk boundary.
- **Check plan first** verifies the image, policy, access and unique locations without running the two readers. Review the object IDs and zero-based UTF-8 byte ranges. Save the plan. **Run checked plan** verifies those same file pins again. Changing an input clears the previous decision.
- An expected empty result needs at least one searchable term. The tokenizer can discard a short word such as `14`. Try the quoted literal `"14"` if that fits your task. Use NFKC queries with ordinary spaces and ASCII punctuation. A prefix or partial word may behave differently from a literal.
- The default decision preserves every old pass. A new success cannot cancel a loss. **Require every check to pass** also requires all new checks, including controls. A mixed plan needs at least one old text success. For example, try **Braille sheet** at 1,199 bytes. When the rule arrives, it lacks one byte. At new limit 1, the entire rule is absent. Increasing the limit alone cannot fix the missing byte.

### What runs and what is saved

Each question runs independently for both locked Tools versions at every distinct limit. **Two packs** first checks the selected image alone. If every new answer meets an accepted plan, it makes two more calls per question on Tools 0.2.5. One searches both images and the other sets a single target ID. Each image searched gets its own receipt. The browser uses the published service classes with a temporary in-memory file adapter, Core 6.2.4 and the receipt commands from CLI 6.2.11. It exports, verifies and cites each caller-redacted receipt, then checks order, exact excerpt bytes and deadlines. Measured settings can be compared without assuming that clipping a longer result reproduces a shorter search. The lab uses no model or external host. Its timing includes setup, verification and message passing.

The offline app sends no queries or files and saves no history. Use trusted input only. A search can return any authorized chunk. The lab requires both query and read access. Private result text is omitted from the display. **A saved ZIP still contains your questions, quoted passages, context, principal, policy and receipt metadata.** Share only what you have permission to share. The private image and original policy file are omitted. The parsed policy remains in receipts. Public examples include the chosen image, policy, license and credits. In **Two packs**, the second image comes from this project when you recheck.

For the browser, use at most 6 questions, 4 passages each, 3 distinct limits from 1 to 8 and 1–8,192 bytes per hit. The image limit is 2 MiB, up to 1,000 chunks. The policy and question JSON each have a 64 KiB limit. Combined input file size × search count must fit in 16 MiB. The worker stops after two minutes, on a file write above 4 MiB or after 12 MiB of receipts. These are workload limits. They do not bound peak memory. For larger runs see the [Node instructions](WINDOW.md#set-your-own-requirements).

## Recheck the download independently

If every new result passes, [check both request orders over MCP](ORDER.md#check-your-own-two-packs). This uses the single-pack run digest. Both packs must accept the same policy and principal. The companion may push a required hit back or answer an empty control.

Before downloading, record the **run/report.json SHA-256** separately. If **scope/report.json** appears, keep its SHA-256 as well. Use that second digest for [replay with Tools or MCP](RECEIVE.md#replay-the-browser-evidence). A paused comparison has just the single-pack report. For example, try **Two packs → Switch to the Windows task** and set the byte ceiling to 312. The digest binds your decision to an exact report when received over a trusted channel. A self-supplied digest cannot establish who approved a run. Keep the original input files and matching project revision. The documented `check/` folder is ignored by Git. Keep other private exports outside the repository. The ZIP lists the native source and lockfile hashes in `README.txt`.

Use Turn the Sheet 1.13.0 with Node.js 22.13+ and npm. For a lab ZIP, match the version in its `README.txt`. Use [1.12.0](https://github.com/AALWindfall/turn-the-sheet/tree/502224e22f7ea22b8ddc10cf4e6a5a665783b6b6) for a 1.12.0 export or [1.11.0](https://github.com/AALWindfall/turn-the-sheet/tree/727db16c8ff20662a5a5525900a141a2fbab9400) for a 1.11.0 export. From the project root, install both locked readers once.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm ci --prefix study --ignore-scripts --no-audit --no-fund
```

Extract the lab ZIP into a new folder named `check` under that root. For **My files**, put your original files in it as `image.v5` and `policy.json`. Replace `REPORT_SHA256` below with the separately approved 64 hex digits. If you selected the strict option, add `--require-all` to the second command.

```sh
node pin-passages.mjs check/image.v5 check/policy.json check/questions.json --check check/plan.json
node read-window.mjs check/image.v5 check/policy.json check/plan.json --recheck check/run REPORT_SHA256
```

The first check locates the exact required passages again. The second uses native filesystem I/O to rerun **every** search, verify and cite the saved files and compare the complete report. Expect `Rechecked all 12 saved receipts` for the default Windows test. The command returns **1** for 1 → 1 and **0** for 1 → 2. Exit **2** means the recheck did not finish. A verified decision to hold an upgrade is a useful result.

## Check the same requirement through a host

For delivery, [check every new result](RECEIVE.md). That path includes the newly passing text question and no-hit control. The instructions below use just **one old passage** to diagnose a byte ceiling.

Try this with the Windows **1 → 2** ZIP, default questions, strict option off. Start from a verified archive. The host check is separate from browser execution.

1. In a separate folder called `core` next to the Turn the Sheet project, use [this exact search-preflight checkout](https://github.com/AALWindfall/knolo-core/tree/ed3be96aaca0aedbbecbee911957e6e97453dcf0) from [upstream PR #4170](https://github.com/HiveForensics-AI/knolo-core/pull/4170). Run `npm ci --ignore-scripts` and `npm run build` there once.
2. Back at the Turn the Sheet root, create a review only after a complete recheck. Generate the test config locally from this project's pinned public files. The config includes local paths. Do not send it to another user or load a sender's config.
3. Run the receiver with each byte limit. Choose new output names for each run.

```sh
node read-window.mjs check/image.v5 check/policy.json check/plan.json --recheck check/run REPORT_SHA256 --review 1 mcp check/review.json
node lab-config.mjs windows 2 312 short.json
node lab-config.mjs windows 2 313 exact.json
node ../core/examples/search-preflight/run.mjs short.json check/run/before-1-1.json check/review.json check/short-evidence
node ../core/examples/search-preflight/run.mjs exact.json check/run/before-1-1.json check/review.json check/exact-evidence
```

The first host command exits 1 and the second exits 0. The first result contains 513 B across both hits and misses the last byte of the required chunk. The second contains 514 B across both hits and delivers it in full. For a separate test, keep the two-hit request and change the **host** ceiling to 1. The required chunk disappears again.

The review takes a one-based text question number, a host and an unused output file. The old search must have passed that question. The review uses the original receipt hash and the planned new limit. It grants no extra probes. It can explain a failed upgrade without changing the decision. For the other adapters repeat the review with `ai-sdk`, `mastra` or `openai-agents` and new output names. MCP uses a linked client and server in memory. The other adapters use their local tools. All four share Knolo Tools. Tests ran locally without accounts or models.

## Rebuild and audit

The HTML is a single file. Build it with the two installations above plus the locked build dependency in `receiver`.

```sh
npm ci --prefix receiver --ignore-scripts --no-audit --no-fund
npm run lab-build
npm run lab-check
npm run upgrade-check
```

`lab-check` verifies the built file and runs its embedded worker with a Node message port. It also passes the exports through the native CLI. With Playwright and a browser available separately, `node lab-browser.cjs` tests the local page. Use `SHEET_BROWSER=firefox` for Firefox. Chromium can use an installed browser via `CHROMIUM_PATH`.

[Build](build-lab.mjs) · [Memory adapter](memory-io.mjs) · [Search and receipts](search-checked.mjs) · [Compare scopes](scope-logic.mjs) · [Receive a plan](receive.mjs) · [Worker](lab-engine.mjs) · [Passage matching](passage-plan.mjs) · [Shared decisions](window-logic.mjs) · [Notices](NOTICE) · [Apache-2.0](LICENSE)

`windows.v5` is upstream's unmodified `verification/skills.v5` at commit `386962e`. Its policy is byte-identical to [policy.json](policy.json). The first-party exercise and Windows questions were prepared for Turn the Sheet. The [worksheet guide](field-guide.md) uses simulated classroom material.
