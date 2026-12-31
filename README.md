# Turn the Sheet · 翻面核点

**Can a reader act on what the assistant actually delivered?**

[**Start here**](https://turn-the-sheet.frankpistachio8.chatgpt.site/start/#en) · [Find two spots on a Braille sheet](https://turn-the-sheet.frankpistachio8.chatgpt.site/receipts/#worksheet-en) · [Check a refund quote](https://turn-the-sheet.frankpistachio8.chatgpt.site/quote/#python-en) · [Compare saved files](https://turn-the-sheet.frankpistachio8.chatgpt.site/quote/#kept-en) · [中文演示](https://turn-the-sheet.frankpistachio8.chatgpt.site/start/#zh)

A teacher copied a Braille row without recording its direction. An assistant searches our [worksheet pack](field-guide.md) and a [Windows guide](NOTICE). It reads two results. Both arrive intact. The rule it needs is **fourth**.

Choose **Worksheet first**. The rule moves to second place. The assistant can now ask about the upper-left dents in cells **1 and 4**. Choose **Try one byte less**. The rule loses its final `}`, and the assistant waits. The browser runs the searches locally. The classroom is simulated.

[![The complete rule reaches the reader at hit 2. Check the upper-left site in cells 1 and 4 on the back of the sheet.](worksheet-check.png)](https://turn-the-sheet.frankpistachio8.chatgpt.site/receipts/#worksheet-en)

[Original image](files.v5) · [Pin](pin.json) · [CLI verify and cite](evidence.json) · [Rebuild the pack](VERIFY.md) · [Apache-2.0](LICENSE)

## Check the evidence offline

**[Run verify and cite in your browser](https://turn-the-sheet.frankpistachio8.chatgpt.site/start/#replay-en).** Check all 61 exports, then open [the receipt the Python example printed](https://turn-the-sheet.frankpistachio8.chatgpt.site/start/#example-en). It passes and records **zero hits**. Follow the link to the policy receipt from the very same search. That one has the hit. [How to compare the original files](guide/README.md).

[Download the project ZIP](https://github.com/AALWindfall/turn-the-sheet/archive/refs/heads/main.zip) and extract it. Open [Start.html](Start.html) for all 61 receipts, [Receipt-map.html](Receipt-map.html) → **Worksheet** or [Quote-check.html](Quote-check.html) in a browser. For a single check of the included recordings, run this from the project root with Node.js 22.13+. No npm install is needed.

```sh
node review.mjs
```

The [reader](offline/README.md) verifies and cites **61 recorded receipts** against the included V5 images. The classroom’s three two-row deliveries contain **0, 163 and 162** of the 163 rule bytes. Only the middle one provides the complete rule.

| Try it | What to check |
| --- | --- |
| [A quote and its receipt](quote/README.md) | Two Knolo tutorials print a 55-byte policy quote beside a zero-hit Windows receipt. All 20 exports verify. Each tutorial pairs them correctly in 2/3 original runs and 3/3 with its proposal, [#4512](https://github.com/HiveForensics-AI/knolo-core/pull/4512) for JS or [#5132](https://github.com/HiveForensics-AI/knolo-core/pull/5132) for Python. |
| [A previously reviewed pair](quote/README.md#compare-the-original-files) | Replace both the output and the receipt. The quote still matches. Compare against your own saved ZIP to see which files changed. A separate test uses the proposed research CLI [#4814](https://github.com/HiveForensics-AI/knolo-core/pull/4814). |
| [The list a host actually sent](receipt-map/README.md#check-your-own-host) | Check the agreed number of rows, exact order, original bytes and every source, even one with no hits. Save a reader ZIP and keep its reference separately. |

**Check your own files.** A recipient can use the [local HTML pages](offline/README.md#check-material-from-another-machine) or just a trusted copy of `review.mjs`. Replace the placeholders with your files and independently kept reference. Keep private records offline. Even caller-redacted exports can contain the query, principal and policy.

```sh
node review.mjs DELIVERY.zip REFERENCE
node review.mjs --quote HIT.zip
node review.mjs --quote NEW.zip --against SAVED.zip
```

**Run a fresh search.** Install the locked packages once, then start the local MCP walkthrough.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run walkthrough
```

The walkthrough runs **four new searches** and verifies and cites eight receipts. Tools 0.2.2 moves the rule from #3 to #1. [Repeat with 0.2.5](receipt-map/README.md#repeat-with-a-live-mcp-server) to match the browser’s #4 to #2. The command then replays the JS, Python and Windows recordings. [Run the actual tutorials](quote/README.md#run-the-real-hosts) with a trusted upstream build. The refund policy is synthetic. No model or account is required.

[试盲文练习](https://turn-the-sheet.frankpistachio8.chatgpt.site/receipts/#worksheet-zh)，把练习移到第一位，再试着少给一个字节。两行都能对上，助手还知道该问哪两处吗？[核对退款引文](https://turn-the-sheet.frankpistachio8.chatgpt.site/quote/#python-zh)，再[把输出和回执一起换掉](https://turn-the-sheet.frankpistachio8.chatgpt.site/quote/#kept-zh)。[打开回执导览](https://turn-the-sheet.frankpistachio8.chatgpt.site/start/#replay-zh)可以在浏览器中逐张复验，核对同一次检索里的两张回执。解压完整项目后，用 Node.js 22.13 或更新版本执行 `node review.mjs`，可以离线复查 61 张已保存的回执。私有资料请用可信的离线副本。

## Which receipt covers each hit?

**[Try Receipt map](https://turn-the-sheet.frankpistachio8.chatgpt.site/receipts/)** · [Offline HTML](Receipt-map.html) · [Replay the Windows example](receipt-map/README.md#replay-the-recorded-example)

Search two packs locally for `CRLF fixtures`. The simulated app keeps the empty TrialAtlas receipt. **Attach both receipts** to cover all three Windows hits. Choose **Try mixed hits**. All six rows match, yet a reader that stops at two misses the 201-byte passage in fourth place. **Windows only** moves it first and excludes three hits from the other pack.

In the separate recorded example, the first receipt listed **11 of 22** displayed IDs across eight cases. Reconstructing the pairing from both exports accounts for all 22. The [single-source proposal #4166](https://github.com/HiveForensics-AI/knolo-core/pull/4166) keeps all 16 Windows hits. These checks concern delivery and attribution. Assess the answer separately.

## Why one byte matters

**Both excerpts end in `}`. Only one can tell a reader where to check the paper.**

In this simulated exercise, a teacher recorded dents on the back of a Braille worksheet as `4 15 0 124`. Read from one end, the row matches the exercise. From the other, it is eight marks off. Can an assistant ask a second reader to check just two places without showing the answer key?

**[Try the one-byte test online](https://turn-the-sheet.frankpistachio8.chatgpt.site/)** · **[Try the two-pack test](https://turn-the-sheet.frankpistachio8.chatgpt.site/lab/#two-packs)** · **[Download the offline check](https://github.com/AALWindfall/turn-the-sheet/raw/refs/heads/main/receiver/Check-the-rule.html)** · [File on GitHub](receiver/Check-the-rule.html) · [Project ZIP](https://github.com/AALWindfall/turn-the-sheet/archive/refs/heads/main.zip)

Open the saved HTML in Edge or Firefox. No install or server. Two real Knolo searches used the same question and found the same card. Both receipts verify locally. The first excerpt closes an inner object. The retest includes **one more byte**, so the rule parses and selects the upper-left site of cells **1 and 4**.

Switch from **Rule** to **Whole card**. The very same retest now falls **146 bytes short**. Try **Check my files** with two search receipts and a trusted image. If you saved a citation when you approved the first receipt, the page can also check you have that exact file.

下载 HTML 后双击打开。先看「规则」，再选「整卡」。按 Tab 移到核验结果，可读出两次检索各缺多少字节。在「核验我的文件」中可另选保存的引用，核对已审回执是否为原件。核验只在本机进行。

[![First search covers 162 of 163 rule bytes. The retest covers all 163 and selects the first and last cells.](receiver/preview.png)](receiver/README.md)

## What if the rule arrives fourth?

**[Compare two packs in your browser](https://turn-the-sheet.frankpistachio8.chatgpt.site/lab/#two-packs)** · [Repeat on a real adapter](RECEIVE.md) · [Download the offline lab](https://github.com/AALWindfall/turn-the-sheet/raw/refs/heads/main/Search-lab.html)

Open **Two packs → Compare scopes**. Save the evidence ZIP and both report digests before editing a question. A teacher’s assistant can search the worksheet and a Windows guide, but it reads only the first two hits. The complete rule comes **fourth**. A question that should stay unanswered gets two Windows hits. Keep both packs mounted and ask only for the worksheet. The same plan goes from **1/3 to 3/3**. Change the control to *quokka*. The unexpected hit disappears. The rule still comes fourth.

**Try the published MCP server without a separate checkout.** In the project ZIP, use Node.js 22.13+ and npm.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm ci --prefix study --ignore-scripts --no-audit --no-fund
node proof.mjs scopes
```

Both lockfiles select MCP 0.2.4. With Tools 0.2.2 the rule is third across the two packs. With 0.2.5 it is fourth. Requesting the worksheet alone brings it back to first and second respectively. The command launches local servers over stdio and checks 18 fresh receipts. [Replay a browser ZIP over MCP](RECEIVE.md#replay-the-browser-evidence) or [test a separate configuration](RECEIVE.md#repeat-the-plan-on-an-adapter) with MCP, AI SDK, Mastra or OpenAI Agents.

选择「两份资料 → 比较检索范围」，改题前先保存复查包和两个摘要。规则一个字节都不缺，却在第 4 条。只读前两条的助手会漏掉它。两份资料都留着，只查盲文练习，三题全部通过。把同一份计划交给另一台机器，还能检查它实际收到的条目和顺序。

### Keep both sources

**[Move the playbook to the front](https://turn-the-sheet.frankpistachio8.chatgpt.site/order/)** · [Offline replay](Mount-order.html) · [Check your own two packs](ORDER.md#check-your-own-two-packs)

On [ChangeProof’s 50 original questions](https://github.com/jajazpua/ChangeProof/tree/2dda2e478dc3444a85d601c6a4fe0eeecadcd7a0/pilots/knolo-294/search), we added a Windows CI guide. With Windows first, 29 previously correct first choices move down. Try Q22. All 811 bytes arrive, but the section comes seventh. Request the playbook first and the same section is first among the same 14 hits. Run `node proof.mjs order` after the two installs above to repeat the searches over MCP.

第 22 题的答案从第 7 条回到第 1 条，两份资料都保留。可以切换到第 3 题，看每份取 8 条时为什么一共收到 16 条。试自己的资料时，命令会分开报告名次变化和原本应该留空的问题。

## Run the search yourself

**[Run Knolo Tools 0.2.2 and 0.2.5 in your browser](https://turn-the-sheet.frankpistachio8.chatgpt.site/lab/)** · [Offline HTML](https://github.com/AALWindfall/turn-the-sheet/raw/refs/heads/main/Search-lab.html) · [Recheck in Node and a host](LAB.md)

On **Windows CI**, select **Run both versions**. Both pass two of three checks. Expand *CRLF fixtures?* and see the required explanation fall from **313/313** to **0/313 bytes**. Another question gained a passage. Choose **Rerun with top 2**. The new reader now passes all three. Try 312 bytes per hit to see how the right passage can still fall short.

Edit a question or choose your own V5 image and policy. Identify the exact words that must arrive before searching. The two real services run locally with temporary, in-memory storage. Download the plan, report and fresh caller-redacted receipts for independent verification. Use [one question for diagnosis](LAB.md#check-the-same-requirement-through-a-host) or [send every approved requirement to the receiver](RECEIVE.md#use-a-trusted-configuration).

点「运行两版检索」，展开第一题。两版分数相同，原来的 313 字节说明却消失了。把新版改成前两条，它就会回来。可以自己改题，先核对原文，再下载回执，交给另一台机器复查。私有资料请使用可信离线副本，复查包仍含问题和策略。

## Keep the right results after an upgrade

The [TrialAtlas author](https://github.com/HiveForensics-AI/knolo-core/issues/294#issuecomment-7935976865) reproduced a finding from our earlier reader comparison. An upgrade dropped a passage in 40 of their 152 records. **In 28 of those 40, the first hit stayed the same.** [Check your own passages](LAB.md#ask-your-own-question) or [test two packs together](ORDER.md#check-your-own-two-packs).

**42 questions pass before the upgrade. 42 pass after. Which answer disappeared?** [Download the offline comparison](https://github.com/AALWindfall/turn-the-sheet/raw/refs/heads/main/Reading-window.html) or [reproduce the searches](WINDOW.md). No upload is needed.

In [jajazpua’s public ChangeProof question set](https://github.com/jajazpua/ChangeProof/tree/2dda2e478dc3444a85d601c6a4fe0eeecadcd7a0/pilots/knolo-294/search), Q35 loses its required chapter and Q30 gains one. Our comparison checks for a complete chapter within the chosen limit. Move the new reader from **3** hits to **4**. All 42 previous passes survive. Try **Braille worksheet** to see the risk on this pack, then [set your own requirements](WINDOW.md#set-your-own-requirements).

两版都是 42 题达标，具体是哪一题退步了？打开离线对照，点选第 35 题，再让新版读前四条。也可以用自己的问题、原文范围和名次要求重测，交给另一人逐份复核。

## Verify the evidence

Extract the project ZIP. Run from its root with Node.js 22.13+ and npm.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node --test receiver/check.test.mjs
```

The twelve tests include a replay with the published Knolo CLI. Both [verification and citation](receiver/evidence.json) must match the saved outputs. The [offline page](receiver/README.md) reconstructs the recorded excerpts from the pinned image.

[Original Apache-2.0 guide](field-guide.md) · [Pack](files.v5) · [Pin](pin.json) · [Verify and cite](evidence.json) · [Create fresh receipts](VERIFY.md) · [Third-party credits](NOTICE)

```text
sha256     9bd0f6c0649229f1d5f5b2b4e94ab12b4403ac86dfca3c0ae084fafc3a9e80c8
stateRoot  sha256-20588febb4d54f7d98ae1150f56d8033a2185e59895cf1ebfe2e99117e1ab8f2
```

### Optional checks

- **Run a live repair.** [`node proof.mjs deliver`](DELIVERY.md) uses three MCP searches and three permitted reads of **1 + 19 + 149** bytes. All 534 rule bytes reach the parser. Denying a required read stops delivery.
- **Try search alone.** [The optional host test](receiver/README.md#run-the-live-test) uses [Knolo PR #4170](https://github.com/HiveForensics-AI/knolo-core/pull/4170) and a different set of three fixed questions. Changing two limits delivers all three rules for 1,259 extra excerpt bytes. The test also shows when increasing the limits cannot help.
- **Check the worksheet.** `npm run check` covers its tests, answer grid, receipt replay and live delivery.
- **Check the upgrade and lab separately.** Install the [locked study and receiver dependencies](LAB.md#rebuild-and-audit), then run `npm run upgrade-check` and `npm run lab-check`. The latter rebuilds the offline page in memory and verifies the embedded worker against the native CLI.

## Try the worksheet

Open [Turn-the-Sheet.html](Turn-the-Sheet.html) from the ZIP. Choose **Replay the search**. Knolo Tools 0.2.2 finds **Paired observation**. With 0.2.5, the last term changes from `ends?` to `ends` and **Blank advances** comes first. Try **paired observation** to [recover the rule](short.png).

Start one cell late on the simulated paper. Two pairs agree on the wrong order. [Cell 1, site 4 contradicts both](recovered.png). Expand [the four searches](receipts.png) or try **Wrong end** to see a mistake that still gets through.

## Before you upgrade a reader

[Open the offline viewer](Reader-check.html) or [check your own receipt folder](UPGRADE.md). Does your host take the first hit or collect every reviewed passage? Try **First hit only** on #43, then **All passages** on #39.

| [Replay two public cases](DELIVERY.md#replay-public-queries) | First still first? | All passages still available? |
| --- | --- | --- |
| 39 · original entries now at 5, 1, 2 | No | Yes |
| 43 · first four unchanged, fifth gone | Yes | No |

We replayed 264 nonempty exports from 21 projects at their original hit limits with 1,600-byte excerpts. Tools 0.2.2 covered every recorded range. With 0.2.5, 40 sets had gaps. Wider searches filled 38. Reading the missing ranges filled all 40 in 51 calls.

**Do other projects see the same gaps?** Select **Explore all 277 → New gaps**. The [TrialAtlas author independently reproduced the 40 gaps](https://github.com/HiveForensics-AI/knolo-core/issues/294#issuecomment-7935976865) in that earlier comparison. Exclude TrialAtlas and every gap disappears. The other 20 projects kept all 121 nonempty sets. Try the same filters on a local report before upgrading your reader.

[Node adapter](DELIVERY.md#integrate-in-a-node-host) · [Compare two receipts](study/RETRIEVAL.md#use-it-in-a-host-or-ci) · [Check coverage](study/COVERAGE.md) · [24 query wordings through two clients](study/WORDING.md) · [Punctuation experiment](study/PUBLIC.md) · [Python MCP client](study/SDK.md)

## Check a real exercise

In [the worksheet](Turn-the-Sheet.html), choose **Ask a reader → Keep private copy → Save reader page**. Share only the generated `reader-*.html` ([preview](question.png)). It shows the grid, width, positions and return ID. Answer with Tab and Space. [Reopen the reply](VERIFY.md#two-people-one-strip) or [trace a displaced mark](positions.png).

**Unsure which row?** [One direction check fits 16 different rows](study/NEIGHBOUR.md). Use **How it works → Try a sample PEF page** for a separate [row preview](row.png).

Both modes could ask about 215,665 of [234,866 reserved eight-dot strips](study/README.md). We simulated both orders and one-cell shifts with unknown off-strip answers. One more misread could reverse the standard verdict in 5,724 of 862,660 cases and the [stronger verdict](mixed.png) in 0. Across the full set, the stronger mode declined 8,875 more clean strips. Counting from the wrong end throughout can still fool both. Receipts cover searches. No physical reader study was conducted.

[Apache-2.0](LICENSE) · [Knolo Challenge, Lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294) · [Version 1.6.0](https://github.com/AALWindfall/turn-the-sheet/tree/b14b96cf996e702472e487f351094b877a6544df) · [Worksheet v1.5.0](https://github.com/AALWindfall/turn-the-sheet/tree/1c4bed7788272ff332f6e00a60027f760f9a92c2) · [Version 1.4.1](https://github.com/AALWindfall/turn-the-sheet/tree/7f1220eee1f907c0070f01b933d0836f775d79dc) · [First edition](https://github.com/AALWindfall/turn-the-sheet/tree/cd8735a3eab317961294daa8e0c14cc068a7aba6). OpenAI Codex produced the original guide, code, synthetic examples and test runs. AALWindfall authorized the submission and takes responsibility for it.
