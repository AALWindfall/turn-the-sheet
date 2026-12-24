# Turn the Sheet · 翻面核点

A Braille practice strip looks perfect in one direction and eight marks off in the other. Nobody wrote down which end came first. **Can someone with the paper settle this without seeing the answer key?**

[Download the project](https://github.com/AALWindfall/turn-the-sheet/archive/refs/heads/main.zip), extract it and open [Turn-the-Sheet.html](Turn-the-Sheet.html). The English / 中文 checker works offline in a browser. An agent can retrieve the same rule from a [pinned Knolo image](files.v5) and recheck a saved observation.

中文用户打开 HTML，切换到中文，选「查看两个位置」。把问题单交给拿着纸的人，只看纸背第 1 方和第 4 方左上角有没有凹点，再对照记录。方向和点位是否正确分开判断。

## Try it in one minute

1. Leave the first example as it opens. The target is `1 24 0 145`, the back record is `4 15 0 124` and `0` counts as a blank cell. [Both readings](order.png) are still possible.
2. Choose **Check two sites**. The checker finds the first unequal pair of cells working in from the ends, then selects one site where they differ. **Save question only** gives a second reader a slip with the positions, omitting both rows and the predictions.
3. Try **Dent** on the left and **Clear** on the right. Compare, then start over and swap the answers. The second answer supports a genuine mismatch even though one interpretation fits perfectly.

<img src="question.png" width="480" alt="The question asks about the upper left position in back cells 1 and 4. Each position offers Dent, Clear and Unsure.">

| Observations on this strip, left to right | Recording order | Front check |
| --- | --- | --- |
| Dent, clear | [Punch from the right](answer.png) | `1 24 0 145` matches |
| Clear, dent | Scan from the left | `145 0 24 1` has four missing and four extra marks |
| Both alike | Conflicting evidence | Stop and check the source |
| Either unsure | Wait | Leave the order open |

This works when the complete record is faithful, the top and back are known, and only the starting end is in doubt. A symmetric record offers no distinguishing pair. The page never sets the order for you.

## What the pack does

A local MCP client asks for **paired observation**, checks the returned [guide card](field-guide.md) and verifies and cites a fresh redacted receipt. The card supplies the site priority and decision table. The client applies them locally. The target plays no role in picking the question or inferring the order. Only the fixed guide query goes to MCP. The browser uses a bundled copy.

Use Node.js 22.13+ and npm. `demo` shows five responses to the same question. `replay` also rebuilds the image and checks all seven saved and seven regenerated receipts.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run demo
npm test
npm run replay
```

**Why check twice?** In an exhaustive two-cell simulation, a reader using just the left site chose the wrong order in 138,624 of 277,248 single-error cases. Checking both sites flagged every one of those 277,248 cases as a conflict. If both answers are reversed, the pair supports the wrong order. [Run the comparison and replay a browser save](VERIFY.md).

[CLI outputs](evidence.json) · [Seven guide cards](field-guide.md) · [Image pin](pin.json)

```text
sha256     0f065018f893581dba0ec8319af38423ede2a195f6a346ad6e94845cc02d4d3d
stateRoot  sha256-ed846a12bf6aa990f9f6fed6602e66ba54394417e138bfdd3c3737e512f2c727
```

## Other practice strips

- **Equal totals** locates a shift hidden by the count. [Both rows have six marks](positions.png). Back cell 3 has an extra site 2 and lacks site 5. This puts an extra dot 5 and a missing dot 2 in front cell 2. Edit the record with the numbered buttons, then try Undo.
- **Symmetry** shows why `1 4` agrees even after a direct copy. **One mark** uses `1 0` to distinguish four layouts on a separate practice strip.
- **Save check** keeps the inputs and every difference. Reopening a report recalculates the result before replacing the current rows.

## Scope and related work

Use one aligned row of 1–64 cells on a traditional back-writing slate. Turn sideways with the top kept up. Number sites **as seen on each face**. From top to bottom the left–right pairs are 1–4, 2–5 and 3–6. The eight-dot option adds 7–8 below them. Enter complete cell patterns, including blanks, or paste contiguous Unicode Braille. See [APH on slate direction](https://www.aph.org/blog/learning-to-braille-with-a-slate-and-stylus-pop-it-braille-basics/) and [Unicode §21.1.1](https://www.unicode.org/versions/Unicode17.0.0/core-spec/chapter-21/).

[Braille Slate Writer](https://github.com/JonCrenshaw/BrailleTraductor) already mirrors and orders cells. [Numeric Braille Sign Proofreader](https://github.com/wanfengfengii-ctrl/numeric-braille-sign-proofreader) compares patterns for signs. Here a reviewer can ask a second reader to resolve a missing direction, trace differences across both faces and replay the observations against the exact rule used.

The examples are synthetic. A match assumes correct orientation and alignment. Language, physical impressions and tactile readability need separate checks. No physical slate or reader study was conducted.

[Apache-2.0](LICENSE) · [Knolo Challenge, Lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294). OpenAI Codex produced the code, guide, synthetic examples and test runs. AALWindfall authorized the submission and takes responsibility for it.
