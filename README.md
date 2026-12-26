# Turn the Sheet · 翻面核点

A teacher has a Braille exercise and a record of the dents on the back. A second reader has the paper. Nobody wrote down which end came first. **The same record can be perfect or eight marks off. What should the reader check without seeing the answer key?**

[Download the project](https://github.com/AALWindfall/turn-the-sheet/archive/refs/heads/main.zip), extract it and open [Turn-the-Sheet.html](Turn-the-Sheet.html). The single file works offline in English and 中文. It carries the Knolo image, all nine query receipts and the checker.

中文用户可直接打开 HTML，选「试试看数偏一方」，再试「错位加误读」。分享时只给持纸人「保存问题页」生成的文件。私有底稿含完整记录。

## Try a miscount

1. Choose **Try a miscount**. The back was recorded right to left as `4 15 0 124`. A blank `0` still takes a cell.
2. Start one cell late. Two pairs now agree on the wrong direction. A third check [points back to cell 1, site 4](answer.png) and stops the comparison.
3. Try [**Shift + misread**](mixed.png) on a second strip. One extra observation in the middle catches both errors. **Wrong end** shows a failure that no amount of sampling on the same row can resolve.

<img src="tour.png" width="630" alt="A reader starts one cell late. Both pairs indicate a left-to-right scan. The upper right position in cell 1 contradicts them.">

## Use it with another reader

Choose **Ask a reader**. Keep the private copy and share only the [reader page](question.png). It gives positions, the grid size and a return ID. The reader can print it or send back a saved reply. **Open reply…** checks the ID and coordinates. The target never decides which question to ask or which order to accept.

Already know the order? [Trace a misplaced mark across both faces](positions.png). You can also take a target from [a PEF file](practice.pef). Use one complete, aligned strip of 1–64 cells, back facing you, top edge up. [Both interpretations](order.png) remain available when the order is unknown.

## Replay with Knolo

A local MCP client fetches **paired observation**, **independent crosscheck** and **counting drift**. Their rules determine the questions and when to stop. The row and the answers stay with the host. A separate recipient can [verify the three fresh receipts](VERIFY.md) without receiving the exercise.

Run with Node.js 22.13+ and npm.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run demo
npm run check
```

[Guide](field-guide.md) · [Verification and citation outputs](evidence.json) · [Pin](pin.json) · [Reproduce the comparisons](study/README.md) · [Windows and Linux tests](study/PLATFORMS.md)

```text
sha256     9bd0f6c0649229f1d5f5b2b4e94ab12b4403ac86dfca3c0ae084fafc3a9e80c8
stateRoot  sha256-20588febb4d54f7d98ae1150f56d8033a2185e59895cf1ebfe2e99117e1ab8f2
```

**What does one extra observation buy?** On 234,866 distinct eight-dot test strips from Liblouis, both modes could ask about 215,665 strips. Across both directions and both one-cell shifts, one additional misread could produce the wrong order in 5,724 of 862,660 cases with the standard check and 0 with **Stronger check**. Off-strip answers were marked unknown. The stronger mode also declined 8,875 more clean strips and averaged 5.12 questions instead of 4.06 on the strips each accepted.

These are simulated answers on external patterns. The record must be faithful. A complete left/right reversal can still fool both modes. Receipts verify guide searches. Language, physical impressions and tactile readability need separate checks. No physical reader study was conducted.

[Apache-2.0](LICENSE) · [Knolo Challenge, Lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294) · [Earlier edition](https://github.com/AALWindfall/turn-the-sheet/tree/cd8735a3eab317961294daa8e0c14cc068a7aba6). OpenAI Codex produced the code, guide, synthetic examples and test runs. AALWindfall authorized the submission and takes responsibility for it.
