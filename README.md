# Turn the Sheet · 翻面核点

A teacher recorded the dents on a Braille worksheet as `4 15 0 124`. From one end, the row matches the exercise. From the other, it is eight marks off. **Where should a second reader check without seeing the answer key?**

On this sheet, start at the **upper left of the first and last cells** on the back, top edge up. Only one of those sites should have a dent. Which one depends on the recording order. A Knolo guide lets the host choose both sites from the record alone. Can an agent still find that rule after a tool update?

**[Open the offline page](Turn-the-Sheet.html)** · Choose **Download raw file** on GitHub and open the saved HTML. Or [extract the project ZIP](https://github.com/AALWindfall/turn-the-sheet/archive/refs/heads/main.zip). No install needed.

1. **Replay the search.** Same image, same question. Knolo Tools 0.2.2 finds **Paired observation**. With 0.2.5 the last term changes from `ends?` to `ends` and **Blank advances** comes first.
2. **Try “paired observation”.** The host rejects the unrelated card, retries once and [checks three complete rules](short.png) against the image.
3. **Check the simulated paper.** Start one cell late. Two pairs agree on the wrong order. [Cell 1, site 4 contradicts both](recovered.png). Expand [the four searches](receipts.png) or try **Wrong end** to see a mistake that still gets through.

打开 HTML，依次选「回放检索」「改搜」「用三条规则核对模拟纸」。实际核对时，只分享「保存问题页」生成的文件。

<img src="lookups.png" width="600" alt="The same question returns Paired observation with Tools 0.2.2 and Blank advances with 0.2.5. The host pauses and offers a shorter query.">

## Verify and run

From the root with Node.js 22.13+ and npm. `recover` verifies 15 saved receipts with CLI 6.2.11 and replays the off-target result and retry. `demo` makes three fresh MCP searches using fixed phrases. `audit` checks their receipts without seeing the worksheet.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node proof.mjs recover
node proof.mjs demo --receipts sheet-evidence
node proof.mjs audit sheet-evidence
npm run check
```

[Guide](field-guide.md) · [Verify and cite outputs](evidence.json) · [Pin](pin.json) · [Repeat 40 MCP searches](study/RETRIEVAL.md) · [Windows, Linux and Orca](study/PLATFORMS.md)

```text
sha256     9bd0f6c0649229f1d5f5b2b4e94ab12b4403ac86dfca3c0ae084fafc3a9e80c8
stateRoot  sha256-20588febb4d54f7d98ae1150f56d8033a2185e59895cf1ebfe2e99117e1ab8f2
```

## Reuse the checks in another host

**Two clients can agree and still miss.** [Direct MCP and Codex app-server](study/WORDING.md) agreed on 24 agent-written searches. Six of 18 searches with a required card missed it. All six out-of-scope requests returned hits.

Try [three real exports](study/WORDING.md#check-three-saved-searches). `baseline` accepts two identical reads. `coverage` flags the missing rule and accepts the retry.

**Why look past the first hit?** Both versions agreed on [121 search cases from 25 public projects](study/PUBLIC.md). We appended one ASCII question mark to each. Ordered results differed in 56 cases, **44 after an identical first entry**. In [case 14](study/COVERAGE.md#when-the-first-change-and-the-first-gap-differ), both tools returned five passages and agreed on the first three. With the added `?`, 0.2.2 moved the original fourth passage to fifth and omitted the original fifth.

[Node and CI](study/RETRIEVAL.md#use-it-in-a-host-or-ci) · [Catch a single missing byte](study/COVERAGE.md) · [Python MCP client](study/SDK.md)

## Check a real exercise

Choose **Ask a reader**. Share only the [printable question page](question.png). It shows the grid, width, positions and return ID. Answer with Tab and Space. [Reopen the reply](VERIFY.md#two-people-one-strip) or [trace a displaced mark](positions.png).

**Unsure which row?** [One direction check fits 16 different rows](study/NEIGHBOUR.md). Use **How it works → Try a sample PEF page** for a separate [row preview](row.png).

Both modes could ask about 215,665 of [234,866 reserved eight-dot strips](study/README.md). We simulated both orders and one-cell shifts with unknown off-strip answers. One more misread could reverse the standard verdict in 5,724 of 862,660 cases and the [stronger verdict](mixed.png) in 0. Across the full set, the stronger mode declined 8,875 more clean strips. Counting from the wrong end throughout can still fool both. Receipts cover searches. No physical reader study was conducted.

[Apache-2.0](LICENSE) · [Knolo Challenge, Lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294) · [First edition](https://github.com/AALWindfall/turn-the-sheet/tree/cd8735a3eab317961294daa8e0c14cc068a7aba6). OpenAI Codex produced the original guide, code, synthetic examples and test runs. AALWindfall authorized the submission and takes responsibility for it.
