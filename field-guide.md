# Recording order · Is this a scan or a punch log?

Keep the top edge up. Use a complete row on a conventional back-writing slate. Stop for positive-writing slates, rotation or an unknown face or top edge.

A scan lists back cells left to right. A punch log lists completed cells right to left, including blank advances. Both use positions **as seen from the back**, upper left = 1. Neither accepts logical dot numbers or individual taps as a back record.

Reverse a punch log once to get a scan. Then reflect the whole scan left to right, reversing cells and swapping columns within cells. When order is missing, compare both ways and ask which was recorded. Picking the one that passes is circular.

For target `1 24 0 145`, the record `4 15 0 124` agrees as a punch log. As a scan it reads `145 0 24 1`.

先确认纸面、上边和抄录方向。背面从左向右抄与按从右向左打点顺序记录，方序恰好相反。不要挑碰巧吻合的解释。

Reference for traditional six-dot slate direction: [American Printing House for the Blind, 2024](https://www.aph.org/blog/learning-to-braille-with-a-slate-and-stylus-pop-it-braille-basics/).

Probe
```json
{"front":"1 24 0 145","back":"4 15 0 124","dots":6,"order":"unknown","expect":"askOrder","outcomes":["different","match"]}
```

# Equal totals · Locate a displaced mark

A count is a quick rejection test only. One extra impression and one omission cancel in the total. Compare the occupied sites of the expected and observed back cell at each aligned index. Report each difference separately. An extra mark is in the observation alone. A missing mark is in the target alone.

Index from one at the left of each face. With width W a difference in back cell j appears in front cell W + 1 − j. A geometric site at the middle left of the back is the middle right on the raised side. Keep the record index too: it is j for a scan and W + 1 − j for a punch log.

Example: `124 0 12 4` and the wanted back `124 0 15 4` both have six marks. The observed third cell has an extra at site 2 and lacks site 5. Reading cell 2 therefore has an extra dot 5 and lacks dot 2. Check the source and inspect the strip. A second impression cannot erase an extra one. These are recorded differences, not an instruction to modify paper.

总数相等也可能一多一少。背面从左数第 3 方的左中位置多一点，右中位置少一点，映到阅读面第 2 方恰好左右互换。

Probe
```json
{"front":"1 24 0 145","back":"124 0 12 4","dots":6,"order":"scan","expect":"different","missing":1,"extra":1,"frontResult":"1 45 0 145"}
```

# Calibration strip · One mark distinguishes four layouts

Use a separate two-cell practice strip. Mark its top edge outside the cells and keep both cell boundaries visible. The intended reading row is `1 0`: upper left of the first cell, then a blank. Inspect the back from left to right. A side turn places the mark at upper right in the last cell.

| Observed back scan | Compatible mapping for this test |
| --- | --- |
| `0 4` | Reverse cell order and swap both columns |
| `0 1` | Reverse cell order only |
| `4 0` | Swap columns only |
| `1 0` | Copy the reading layout |

Two cells are the minimum to test reversal. At least one marked site is needed to test a column swap. This strip meets both bounds. One mark anywhere else is outside these four hypotheses. Check orientation and alignment again. A match identifies a mapping in this model, not how anyone actually moved the stylus.

用独立试条，一方只标左上点，另一方留空。保留纸张上边和两个方框，观察一个点落在哪一方、哪一列，就能区分四种布局。

Probe
```json
{"front":"1 0","back":"0 4","dots":6,"order":"scan","expect":"match","fits":["turn"],"variants":["0 4","0 1","4 0","1 0"]}
```

# Symmetry · A match may hide the method

A mirror-symmetric strip is a poor diagnostic. Take the target `1 4`. Reversing both cells and columns gives `1 4`, exactly what copying would produce. The observed shape agrees, but those two procedures cannot be separated on this input. An empty row of marked-out cells admits all four mappings. A single cell never tests cell order.

Keep two answers separate. Do positions agree under the declared recording order? Which mapping hypotheses would give this pattern? List every compatible mapping. If the user wants to test a workflow rather than this row, choose a fresh, asymmetric strip. If the order was never recorded and both interpretations match, report that agreement without guessing the recording order.

对称样条可能把操作错误藏起来。点位吻合只适用于这一行。要判断操作方法，请换一条非对称试样。

Probe
```json
{"front":"1 4","back":"1 4","dots":6,"order":"scan","expect":"match","fits":["turn","copy"]}
```

# Bottom pair · Eight dot geometry and Unicode

Use viewer coordinates, top edge up, on each face independently. The first three rows of geometric sites are 1 opposite 4, 2 opposite 5 and 3 opposite 6. In the eight-dot grid used here the fourth row has 7 on the left and 8 on the right. A horizontal reflection swaps each pair. It never moves a top site to the bottom. Logical Braille dot 1 is still dot 1 when punched at the back's upper right, here called back site 4.

Unicode assigns one character to each positional pattern from U+2800 through U+28FF. Dot d sets bit d − 1 of the offset from U+2800. Example U+284B is dots 1247. A horizontal reflection maps those positions to 1458. Reject the pattern in six-dot mode. This eight-dot extension describes a grid, not a claim that a given slate supports it. The pattern alone cannot supply a linguistic interpretation or establish tactile quality.

标准的八点排布把 7、8 放在最下一排。翻面时二者互换。六点模式遇到它们应停止核对，不能直接丢弃。

Reference for dot geometry and character encoding: [Unicode 17.0, section 21.1.1](https://www.unicode.org/versions/Unicode17.0.0/core-spec/chapter-21/).

Probe
```json
{"front":"7 8 1247","back":"1458 7 8","dots":8,"order":"scan","expect":"match","frontResult":"7 8 1247"}
```

# Blank advances · Preserve width at both ends

Both sides must cover the same complete row between known boundaries. A blank advances by one cell. A missing observation is unknown and must never be filled with a blank. A cropped edge or unequal widths invalidate positional comparison. Do not trim, shift the shorter row, or compare only overlapping cells.

Use one increasing string of site numbers per cell and exactly one ASCII space between cells. Write `0` for an explicitly blank cell. Alternatively enter a contiguous row of Unicode Braille patterns. U+2800 is a blank cell. An ordinary space is not a Braille pattern. Record the row length alongside Unicode when moving data between tools.

Example: `0 1 0 0` needs `0 0 4 0` on the back. Dropping the last token could turn a four-cell job into an apparently plausible three-cell comparison. Reject the unequal pair even if every remaining mark looks right.

空方占一个位置，未知方不能用零补齐。两面必须取自同一行的完整边界。不要裁掉开头或结尾的空方。

Probe
```json
{"front":"0 1 0 0","back":"0 0 4","dots":6,"order":"scan","error":"width"}
```

# Paired observation · Ask about two sites before showing a target

Use a complete back record of whole cells in viewer coordinates. Keep the same face, top and boundaries. The only unknown is which end came first. Compare opposite record cells from the outside in. At the first unequal pair, take the first differing site in priority order.

Ask about that site in both physical cells, counted from the left of the back. Withhold the target and predictions. For each answer, write 1 if it agrees with the record at that index, 0 otherwise. Use the table below. If either answer is unavailable use partial. If no pair differs use flat.

One wrong answer creates a conflict when the record is faithful. Two wrong answers can mimic the other order. Never certify a whole row from two sites. Stop on a conflict and check the source.

从纸背左端数，查看指定两方的同一位置。先观察再对照。只错看一处会冲突，两处都看反仍可能误判。

Rule
```json
{"id":"paired-sites/1","priority":[1,4,2,5,3,6,7,8],"table":{"11":"scan","00":"punch","10":"conflict","01":"conflict","partial":"wait","flat":"indistinguishable"}}
```

Probe
```json
{"back":"4 15 0 124","dots":6,"pair":[1,4,1],"raw":{"10":"punch","01":"scan","00":"conflict","11":"conflict","?0":"wait"}}
```

# Independent crosscheck · Reserve a second pair before collecting answers

Two inverted answers can agree on the wrong end. Keep the first pair. Reserve a second from other cells before taking either answer. Withhold both rows and predictions. The coordinates reveal some structure.

Continue inward. Prefer the first unequal mirrored pair with a new differing site in priority order. Fall back to the first unequal pair at the same site. Use the two-site rule twice.

Require two complete pairs to agree. On conflict check the face, top, edges and source. Otherwise wait for unclear answers. One pair is limited. Symmetric rows offer no direction.

With the example below, changing 1001 to 0101 splits the votes. Changing all four to 0110 still fools both checks. Separate cells cannot ensure independent errors.

先定两组不同的方，再观察。冲突就停，只有一组证据不足。整行弄反仍可能误判。

Rule
```json
{"id":"independent-crosscheck/1","reserve":"different-site-first","table":{"scan+scan":"scan","punch+punch":"punch","opposed":"conflict","invalid":"conflict","partial":"wait","single":"limited","none":"indistinguishable"}}
```

Probe
```json
{"back":"4 15 0 124","dots":6,"pairs":[[1,4,1],[2,3,5]],"raw":{"1001":"punch","0110":"scan","0101":"conflict","10?1":"wait","0001":"conflict"}}
```

# Counting drift · Can a one-cell shift mimic the opposite end?

Keep the first pair. Try every disjoint, unequal mirrored pair and each differing site. Model a whole strip counted one cell left or right, in either true order. Off-strip answers are unconstrained.

For each mistake require one in-bounds answer that would contradict the opposite order. Strict mode requires two, so one extra misread cannot hide the shift. Also use a different site number for the second pair and add a control whose value is the same in either order. These catch consistent inversion at a single site number or of all answers.

Minimize extra sites before applying the reserve preference. Require all answers to fit. Stop if no plan works. A faithful record is essential. Counting from the wrong end can still fool either check.

整行偏一方时，普通模式至少要有一处能排除误判。加强模式要求两处，另设对照。始终从另一端数仍会误判。

Rule
```json
{"id":"counting-drift/2","offsets":[-1,1],"edge":"unknown","budget":2,"onAlias":"realign","strict":{"differentSite":true,"control":true,"minimum":2}}
```

Probe
```json
{"drift":true,"back":"0 1 0 1","dots":6,"expect":"realign","strictBack":"1 2 4 0 0","raw":"01010"}
```

