# Turn the Sheet · 翻面核点

A Braille slate exercise arrives with a target row and a record of the back. **Which end did the recorder start from?** A reviewer who guesses can reject a correct strip.

[Download the project](https://github.com/AALWindfall/turn-the-sheet/archive/refs/heads/main.zip), extract it and open [Turn-the-Sheet.html](Turn-the-Sheet.html) in a browser. The English / 中文 checker works offline as a single file. [Six guide cards](field-guide.md) and a [pinned Knolo image](files.v5) let an agent check the same cases.

中文用户可直接打开 HTML，先选「先确认方向」。只切换查看方式，不会替你确认记录顺序。选「总数相等」可以逐点追踪纸背和阅读面上的差异。

## Try the same row twice

The target is `1 24 0 145`. The back record is `4 15 0 124`. A zero occupies one blank cell.

| How the back was listed | Reconstructed front | Result |
| --- | --- | --- |
| From the left, as a scan | `145 0 24 1` | Four missing, four extra |
| From the right, in punch order | `1 24 0 145` | Matches |

With the order unknown, the checker keeps both readings, returns `askOrder` and leaves position editing off. Select either view to inspect it.

<img src="order.png" width="640" alt="The same recorded row gives two reconstructed fronts. A dashed line connects the fourth reading cell to the first cell on the back.">

- **Equal totals** locates a shift hidden by the count. [Both rows have six marks](positions.png). Back cell 3 has an extra site 2 and lacks site 5. This puts an extra dot 5 and a missing dot 2 in front cell 2. Edit the record with the numbered buttons, then try Undo.
- **Symmetry** shows why `1 4` agrees even after a direct copy. **One mark** uses `1 0` to distinguish four layouts on a separate practice strip.
- **Save check** keeps the inputs and every difference. Reopening a report recalculates the result before replacing the current rows.

## Run the evidence

Use Node.js 22.13+ and npm. The geometry tests also run without dependencies.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run replay
```

Replay verifies and cites all six saved receipts, tries the shipped image over local MCP and rebuilds it from the guide. It also tries every wrong pairing of receipt and guide card. **All six receipts verify, yet 30 of the 36 pairings answer the wrong question.** The application checks the selected text and runs the card's example separately.

[CLI outputs](evidence.json) · [Mount, replay and test details](VERIFY.md) · [Image pin](pin.json)

```text
sha256     8edfd2ba690573cf6fb44233ac3de3eda08a11aff986a90e4fc278c30c96cf45
stateRoot  sha256-1ea234c6d74cbda0cec12cf23e2c1290dbfbf648bce8263c3a49807651a22d71
```

## Scope and related work

Use one aligned row of 1–64 cells on a traditional back-writing slate. Turn sideways with the top kept up. Number sites **as seen on each face**. From top to bottom the left–right pairs are 1–4, 2–5 and 3–6. The eight-dot option adds 7–8 below them. Enter complete cell patterns, including blanks, or paste contiguous Unicode Braille. See [APH on slate direction](https://www.aph.org/blog/learning-to-braille-with-a-slate-and-stylus-pop-it-braille-basics/) and [Unicode §21.1.1](https://www.unicode.org/versions/Unicode17.0.0/core-spec/chapter-21/).

[Braille Slate Writer](https://github.com/JonCrenshaw/BrailleTraductor) already mirrors and orders cells. [Numeric Braille Sign Proofreader](https://github.com/wanfengfengii-ctrl/numeric-braille-sign-proofreader) compares patterns for signs. This project focuses on incomplete recording instructions, ambiguous matches and tracing each difference across three indices.

The examples are synthetic. A match assumes correct orientation and alignment. Language, physical impressions and tactile readability need separate checks. No physical slate or reader study was conducted.

[Apache-2.0](LICENSE) · [Knolo Challenge, Lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294). OpenAI Codex produced the code, guide, synthetic examples and test runs. AALWindfall authorized the submission and takes responsibility for it.

