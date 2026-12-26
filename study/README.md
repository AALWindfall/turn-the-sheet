# How many observations should a reader make?

A pair that disagrees with its mirror is enough to distinguish two starting ends under perfect observation. Two misreads can flip that verdict. A second pair helps, yet a reader counting from the wrong cell can fool both pairs together. We tested which questions would catch those errors, how much extra work they require and when to stop asking.

All reader answers here are **simulated** from public pattern data. Each input is a strip with fixed boundaries. The tests measure order selection under specified mistakes. They do not measure translation accuracy, the frequency of mistakes, tactile quality or user performance.

## Main comparison

For each distinct strip, generate both possible records. Simulate counting every cell one place left or right. At an off-strip position report `?`. In turn, invert one **in-bounds** answer and test whether any such inversion could lead to the wrong order. Count a strip/order/shift combination once even if several flips could fool the plan. Compare on exactly the strips for which both modes can ask.

| Source | Shared strips | Order/shift cases | Standard can be fooled | Stronger can be fooled |
| --- | ---: | ---: | ---: | ---: |
| [English six-dot](words.json), used during design | 98,091 | 392,364 | 4,974 | 0 |
| [Danish eight-dot](danish.json), reserved for the stronger check | 215,665 | 862,660 | 5,724 | 0 |

Each mode chooses its own positions. With the same Danish strips, the standard plan tested 2,620,728 separate in-bounds flips and the stronger plan 3,431,388. When an off-strip answer can be **either** bit, a more severe stress test, 442,092 of those 862,660 combinations admitted a wrong standard answer and none admitted a wrong stronger answer. We enumerated 7,695,564 assignments for the stronger plan in that test. Inspect `strengthened.mixed.standardOnStrictRows` and `strengthened.mixed.strict`.

**The cost matters.** Every clean release in these tests selected the recorded direction. Cases held for insufficient evidence count toward the denominator. The question average is per clean case offered a question.

| Source and mode | Clean cases | Right | Held | Mean sites |
| --- | ---: | ---: | ---: | ---: |
| [Dotify development](development.json) · standard | 1,456 | 1,084 | 372 | 4.08 |
| [Dotify reserved](held.json) · standard | 10,296 | 9,548 | 748 | 4.02 |
| English · standard | 212,782 | 205,466 | 7,316 | 4.07 |
| English · stronger | 212,782 | 196,182 | 16,600 | 5.16 |
| Danish · standard | 469,732 | 449,080 | 20,652 | 4.06 |
| Danish · stronger | 469,732 | 431,330 | 38,402 | 5.12 |

Neither mode can form two disjoint pairs on one to three cells. For example, all 14,118 Danish direction cases of this length were held. The stronger check could ask on 211,548 of 235,660 cases of length 4–8 and 219,782 of 219,954 longer cases.

**Failures that remain.** Counting from the opposite end throughout produces the exact answers of a genuine opposite record. That fooled every issued plan, including all 431,330 stronger Danish cases. Reversing every dent/clear answer fooled the standard plan in 432,744 Danish cases. The stronger plan withheld all 431,330 of its cases under that separate error. A different face, an unfaithful record, a cropped boundary or other combinations of mistakes can invalidate the model.

## Why these questions?

The host reads the last three cards of the [field guide](../field-guide.md). The original pair stays fixed. Each additional directional pair must use two other cells. The two possible orders predict opposite values at each of those four positions. Flipping up to three answers cannot turn one complete prediction into the other. Unknown values withhold a verdict too.

**Standard.** For either true order and each shift of one cell, find an in-bounds answer which disagrees with the *opposite*, aligned prediction. Treat out-of-bounds answers as unconstrained. The [planner](../drift.mjs) represents the four mistakes with four bits. It tries every admissible reserve pair and computes the shortest list of up to two additional sites covering the remaining mistakes.

**Stronger.** Require two distinct disagreements for each mistake. One extra misread can remove at most one. Use a different site number in the second pair to resist consistent inversion of a single site number. Require a control where both orders predict the same value to catch inversion of every answer. Try that control and, if needed, one more site. All answers must fit a single order.

For each plan minimize extra sites first, then prefer a different site number, inward order and site priority. The minimum is conditional on the first pair, disjoint pairs and the chosen mode. [The brute-force reference](../minimum.test.mjs) independently enumerates options for 10,752 strips of length 4–6 over two four-pattern alphabets. It also checks the opposite prediction with arbitrary edge values. The two modes either return their own plan or withhold the comparison.

### What changed from one pair?

| One-cell shifts with unknown edges | Cases | Wrong with one pair | Wrong with two pairs | Wrong with standard | Standard right / held |
| --- | ---: | ---: | ---: | ---: | ---: |
| Dotify development | 2,912 | 52 | 14 | 0 | 16 / 2,896 |
| Dotify reserved | 20,592 | 76 | 30 | 0 | 18 / 20,574 |
| English | 425,564 | 5,206 | 1,206 | 0 | 470 / 425,094 |
| Danish | 939,464 | 5,948 | 1,438 | 0 | 662 / 938,802 |

Most shifted cases stop. On clean reserved Dotify records, [the earlier rule](https://github.com/AALWindfall/turn-the-sheet/tree/cd8735a3eab317961294daa8e0c14cc068a7aba6) could decide 10,190 cases, the two-pair rule 9,558 and standard 9,548. Under a double inversion of the first pair, the earlier rule chose the wrong order in every one of the 9,548 shared cases. Standard held them all.

[The development comparison](results.json) includes one site, a pair, three unanimous sites and two complete pairs, before adding shift controls. It also replans after a single error in the source record. It cannot establish that a record is faithful.

## Reproduce the results

Use Python 3.9+ and Node.js 22.13+ at the repository root. No Python packages are required. Download these original files separately. Preserve the bytes and filenames. They are not part of this distribution.

| Local filename | Pinned source |
| --- | --- |
| `dotify.zip` | [Dotify Library source ZIP](https://codeload.github.com/mtmse/dotify.library/zip/f9347f64bb576f21815eba7964a8f058da329417) |
| `en-ueb-g2-dictionary_harness.yaml` | [Liblouis English fixture](https://raw.githubusercontent.com/liblouis/liblouis/f1aacd88bcf434e3b218d7dcc955f843c652ad6d/tests/braille-specs/en-ueb-g2-dictionary_harness.yaml) |
| `da-dk-g28-dictionary_harness.yaml` | [Liblouis Danish fixture](https://raw.githubusercontent.com/liblouis/liblouis/f1aacd88bcf434e3b218d7dcc955f843c652ad6d/tests/braille-specs/da-dk-g28-dictionary_harness.yaml) |

```sh
python study/fixtures.py dotify.zip | node study/compare.mjs --check
python study/fixtures.py dotify.zip | node study/drift-trial.mjs --check
python study/fixtures.py dotify.zip --held | node study/drift-trial.mjs --check
python study/words.py en-ueb-g2-dictionary_harness.yaml dotify.zip | node study/drift-trial.mjs --check
python study/words.py en-ueb-g2-dictionary_harness.yaml dotify.zip da-dk-g28-dictionary_harness.yaml | node study/drift-trial.mjs --check
```

The last four lines compare all computed fields to the saved JSON. To run the identical study with rules obtained from **fresh Knolo MCP queries**, install as in [VERIFY](../VERIFY.md) and replace `node study/drift-trial.mjs --check` with `node proof.mjs trial` on any of those four lines. The larger tests enumerate millions of assignments. Only the fixed guide queries enter MCP. The script consumes the public fixture stream locally and emits aggregate results plus live query evidence.

### Selection and chronology

1. [fixtures.py](fixtures.py) reads the 251 files ending in `-expected.pef` under `integrationtest/`. Use explicit 1–64 cell rows only. Preserve U+2800 and every leading and trailing cell. No padding. There were 5,334 eligible rows and 728 distinct patterns. The initial two pairs left 14 wrong shifted decisions. That motivated the standard offset check.
2. Test that check on all 25 `test/**/*.pef` files in the same archive excluding names containing `NotValid`, case-insensitive. Remove eight previously seen patterns (122 occurrences), leaving 16,867 occurrences and 5,148 distinct strips. These are separate fixtures in the **same upstream project**.
3. [words.py](words.py) selects exact two-field, single-line literal patterns from the Liblouis English dictionary harness using the published regular expression. It excludes flags, comments and spacing variants. Of 106,482 matches remove 50 overlapping patterns. The remaining 106,432 occurrences represent 106,391 patterns. Standard had 5,176 wrong shift-plus-flip cases before restricting to shared strips. This finding prompted the stronger mode.
4. Keep that mode fixed for the Danish dictionary at the same Liblouis revision. Use the equivalent eight-dot selection and the declared eight-dot grid. Remove all patterns seen in either Dotify set or matched in the English fixture. Of 237,657 matches, 2,791 overlapped. The remaining 234,866 strips were distinct. Neither dictionary test validates a language or a translation.

Each unique pattern receives equal weight. The JSON also records ordinary question counts with occurrence weights. Python reflects the entire grid, line by line, using the physical left and right columns of every cell. The JS trial checks that reconstruction, generates answers independently of the planner and counts held, right and wrong decisions. It does not assume that a matching target proves the order.

### Independent geometry checks

- `python reference.py` compares 256 Unicode character names and independent reflections of all 4,096 six-dot and 65,536 eight-dot pairs. Optionally pass the path to [UnicodeData.txt](https://www.unicode.org/Public/17.0.0/ucd/UnicodeData.txt). See [Unicode 17, section 21.1.1](https://www.unicode.org/versions/Unicode17.0.0/core-spec/chapter-21/) and [APH on traditional slate writing](https://www.aph.org/blog/learning-to-braille-with-a-slate-and-stylus-pop-it-braille-basics/).
- [Braille Slate Writer](https://github.com/JonCrenshaw/BrailleTraductor/tree/602555988edacb736039b8dd126f1c3963a1147b/src/engine) already converts reading cells into writing positions. Its six-dot `toWritingOrder` agreed with the independent grid on [728 development](writer-development.json), [5,124 reserved](writer-held.json) and [106,391 English](writer-words.json) strips. Twenty-four reserved eight-dot strips fell outside that comparison.
- To repeat the optional check, inspect and save `cell.ts`, `symbols.ts` and `layout.ts` from that pinned engine directory in a local `engine` folder. With Node 24, replace the right side of a six-dot pipeline above with `node --permission --allow-fs-read=. --allow-fs-read=engine study/slate-writer.mjs engine`. This runs the supplied upstream code after checking normalized hashes. The script strips TypeScript syntax and rewrites the two relative imports. No upstream code or data is included here.
- [Numeric Braille Sign Proofreader](https://github.com/wanfengfengii-ctrl/numeric-braille-sign-proofreader) compares expected patterns on signs. Turn the Sheet addresses the missing starting end of a back record and the exchange of observations before comparing a target.
