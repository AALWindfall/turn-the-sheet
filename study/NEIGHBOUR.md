# What if the reader checks the next row?

A question that distinguishes two recording orders can be useless for finding the right line. On one public eight-dot chart, **all 16 different patterns on the page give the same answers** to the direction question prepared for row 4.

## Try the private row check

Open [the offline page](../Turn-the-Sheet.html). Choose **How it works → Try a sample PEF page → Find the row among 2 of this width**. In the [built-in example](../row.png), mark both sites **Clear**. Only row 2 fits. Change one answer to **Dent** and neither fits. **Preview row 2** changes the selection in the PEF dialog only. Confirm the physical row and ends before adopting the target.

For another file choose **Use a PEF row…** and select the page and an example of the correct width. The button appears when at least two available rows have that width. This check uses only the selected page's literal, same-width patterns. The chosen target and the back record have no role in selecting sites within that group. The owner can ask about the positions privately. These answers stay out of the ordinary direction question, its report and Knolo.

The [planner](../locator.mjs) reflects each possible front row to its physical back, preserving top and bottom. It selects up to eight sites. At each step it picks the site that separates the most row pairs that still differ in fewer than two answers. Ties go to the leftmost cell, then sites 1, 4, 2, 5, 3, 6, 7, 8. It uses the bottom sites if at least one pattern needs them.

If two patterns differ at two or more selected sites, flipping one answer cannot turn one complete prediction into the other. This detects a single flipped answer under the model. It does not repair it. The page withholds a preview recommendation for an unclear answer, no match, identical matching rows or insufficient separation within eight sites. It can still list compatible row numbers. Check the correct page, physical span, grid, orientation and faithful embossing separately. Repeated patterns and combinations of errors can defeat a spot check.

## Real chart, simulated observations

Save the original [eight-dot PEF chart](https://raw.githubusercontent.com/braillespecs/pef/589cf1f1cb9e4a56f2fe4ccf85c6a86fb0ceb0a6/src/examples/8-dot-chart.pef) locally as `8-dot-chart.pef`. From the repository root run

```sh
node study/neighbour.mjs 8-dot-chart.pef
```

[This test](neighbour.mjs) checks the SHA-256 and reads page 2, counting empty row elements. Rows 4 and 5 differ at eight sites. The **direction** checks for row 4 still get `1010` in standard mode and `101001` in stronger mode on every nonempty row. Both orders reproduce the same blind spot. With the record unchanged, a missing dent at cell 1, site 7 still gives a record match. Removing the observed dent at site 4 instead stops the comparison.

For **row identification**, the four sites 1, 2, 3 and 8 in back cell 1 split all 16 rows. Four binary answers are the minimum for 16 possibilities. But each of the 64 single flips points to a different row. The page also asks about those sites in cell 3. Of 128 single flips, all give no match. Try this on the chart with the page set to 2 and the width to 16 cells.

| Row | Cell 1, sites 1, 2, 3, 8 | Cell 3, sites 1, 2, 3, 8 |
| ---: | --- | --- |
| 4 | Clear, clear, clear, clear | Clear, clear, clear, clear |
| 5 | Dent, clear, clear, clear | Dent, clear, clear, clear |

## More pages

Use the [pinned Dotify archive](https://codeload.github.com/mtmse/dotify.library/zip/f9347f64bb576f21815eba7964a8f058da329417) and Python 3.9+. The [extractor](fixtures.py) verifies both source sets used for the [direction experiments](README.md). Here we pool the pages and **keep repeated rows**. The [runner](locate.mjs) checks exact counts and each simulated single flip. This is a follow-up analysis on the pooled files.

```sh
python -I study/fixtures.py dotify.zip --pages | node study/locate.mjs
```

Across 276 files, 275 contained eligible rows. We found 22,323 eligible rows on 2,211 pages. We excluded 10,521 rows with no other row of that width on the page. Of the 11,802 rows left, the page offered 8,582 unique previews. It held 3,090 duplicate rows, 104 rows for inadequate separation and 26 for the eight-site limit.

| On the same 8,582 rows both methods could identify | Total single flips tested | Rows where some flip could select a different row |
| --- | ---: | ---: |
| Require one difference, up to six sites | 12,907 | 8,279 |
| Require two differences, up to eight sites | 23,889 | 0 |

The stricter plan uses 2.78 observations per eligible preview on average. It declines 130 more rows. These are simulated errors under controlled assumptions. The counts do not estimate how often a person selects the wrong line.
