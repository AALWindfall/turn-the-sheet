# Will my existing searches survive a reader upgrade?

One host extracts a reviewed byte range from the first hit. Another needs every passage it reviewed, but can put them back in order. **They can disagree in both directions.**

Download [Reader-check.html](Reader-check.html) with **Download raw file** and open it offline. On **#43**, switch from **All passages** to **First hit only**. Select **#39** and switch back. To hear the result on demand, press Tab after **All passages** (twice after **First hit only**), then Enter on **Go to decision**. This focuses the decision heading with its explanation. A screen reader may only announce the pressed button on a mode change. The [public replay](DELIVERY.md#replay-public-queries) checks stored positions and byte counts against new runs.

| Same queries on Tools 0.2.2 and 0.2.5 | Old first passage still first | All old passages available |
| --- | --- | --- |
| [Case 39](DELIVERY.md#replay-public-queries) · original entries now at **5, 1, 2** | No | Yes |
| Case 43 · original entries now at **1, 2, 3, 4, missing** | Yes | No |

<img src="upgrade.png" width="720" alt="Case 43. The first four ranks are unchanged. The fifth passage is missing. One authorized read restored its 734 bytes.">

**Explore all 277** opens the saved results from 21 projects, including 13 empty references. Choose **New gaps** to see searches that passed on 0.2.2 but fail on 0.2.5. Switch from **All passages** to **First hit only** on #43. The input stays selected, so a filter that no longer includes it clears. Select **Rules disagree** to keep just the 34 cases where these requirements lead to opposite decisions on 0.2.5.

Check **Exclude TrialAtlas** to remove the largest project. Both readers then cover all 121 nonempty references from the other 20 projects. The four remaining empty references have no required passages. The page stores hashes, positions, an indicator for the largest project and byte counts. No original query or passage text is needed. The data comes from 24 separate image batches.

## Run on this guide

Use Node.js 22.13+ at the repository root. After the two pinned installs the checks run offline.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm ci --prefix study --ignore-scripts --no-audit --no-fund
npm run upgrade-check
node upgrade.mjs files.v5 receipt-spots.json
```

The fixed phrase still selects the required rule. The last command exits **0**. Now batch it with the original natural question about both ends. Run the next command separately. Expect exit **1**.

```sh
node upgrade.mjs --probe files.v5 receipt-spots.json study/tools-0.2.2.json
```

Input 1 stays `kept`. Input 2 is `lost`. In the proposed version the answer to the second question starts with **Blank advances** and the paired check is absent. With permission, one separate read recovers 1,346 bytes. The check still fails because search alone lost a required card. A host can keep its current reader, review a different question or explicitly [handle missing bytes](DELIVERY.md) before switching.

Does increasing the hit limit solve it? The last [upgrade test](upgrade.test.mjs) asks the same question with a limit of eight. Both readers find seven passages. The original entries now appear at positions **2, 3, 4, 1, 5, 6, 7**. A reader that can reorder those entries already has the required text. A reader that takes the first still gets **Blank advances**.

## Run on your pack

```text
node upgrade.mjs [--first] [--probe] [--cap BYTES] IMAGE REVIEWED...
```

Use a trusted image and one or more reviewed, caller-redacted Knolo query exports for that exact image. You may also pass a directory containing the exports. Directories contribute all immediate `.json` files in JavaScript string sort order. The command never searches subdirectories. Prefer a dedicated directory with only the exports you want to test.

Keep each export as its own original file. A combined evidence report is not a query export. Reformatting a bundle can leave a valid receipt with a different citation digest. Check the published `bundleSha256` against the exact file before relying on a pre-existing citation.

- **Default** requires every recorded interval on its original object, in any order. A longer excerpt is acceptable.
- **`--first`** requires only the original first interval and requires it at position one. A move can break that contract even when no bytes were lost. Both modes accept longer excerpts. Slice the reviewed interval before parsing structured text.
- **`--cap`** sets a common per-excerpt limit of 1 to 65,536 bytes, default 1,600. Each original query and hit limit is reused verbatim. The original excerpt cap cannot be inferred from a receipt.
- **`--probe`** tries the [delivery adapter](delivery.mjs) locally for each unmet, nonempty reference on 0.2.5. It may recover by reordering a hit already returned, or use the same session to read missing ranges with the same permissions. A refusal, inconsistent bytes or exhausted budget holds the result. No extra reads are made without this flag.

| Exit | Meaning for the proposed reader |
| ---: | --- |
| 0 | Every input met the selected search requirement on 0.2.5. |
| 1 | At least one requirement was unmet, or an empty reference provided no evidence. A successful read probe does not change this. |
| 2 | Invalid input, unsupported query, verification or execution failure. No partial report is emitted. |

The JSON identifies inputs by one-based index and SHA-256 of their original bytes. `before.at` and `after.at` give the position of each required interval, or `null` if missing. `kept` and `lost` distinguish retention from a new gap. `gained` means only the proposed version met the requirement. `gap-on-both` identifies an existing problem. `empty-reference` has no usable requirement. In CI retain this exit code. Use separate runs when different consumers need different checks.

To inspect the batch locally, append `> report.json` and choose **Open local report**. The viewer reads UTF-8 and the BOM-marked UTF-16 LE produced by Windows PowerShell 5.1 redirection. Use **New gaps** to review a proposed change, **Gaps on both** to find existing problems, and **Empty** to find inputs with no reference passages. The pager keeps the original input numbers.

A default report stores every position, so you can also inspect the first hit. A `--first` report only contains that position, so the full check and **Rules disagree** are unavailable. An alternate view cannot infer the result of an unmeasured read probe. The file stays in memory. The viewer checks report structure. Only the command verifies the actual searches.

The [local services](live-readers.mjs) run the two installed Tools versions with Core 6.2.4. They mount one local copy per job using the reviewed policy, principal and pin, with a local test agent. CLI 6.2.11 verifies and cites the originals and fresh exports. The check compares returned excerpts to the actual image bytes. It never runs the publisher's project or prints queries, file names or passage text. Keep exports private. Caller redaction leaves the query visible.

Limits are 256 exports per batch, 1 MiB per export and 32 MiB per image. Use ordinary text queries with one hit per object and a recorded hit limit of 1 to 1,000. Probe limits are 32 reads and 262,144 delivered bytes per job. Only test data and policies you are entitled to use. Search verification cannot tell whether the chosen passages are relevant or whether a later application used them.

## A check on an upstream example

Take `skills.v5` and `search.receipt.json` from the [Windows Node CI pack](https://github.com/HiveForensics-AI/knolo-core/tree/386962ea771253944ed2f33ac99b098270770d76/examples/windows-node-ci-pack/verification) in Knolo's own repository. In a local copy, put just those two files in `sheet-evidence-windows`. No code from that repository is needed.

```sh
node upgrade.mjs --first --cap 256 sheet-evidence-windows/skills.v5 sheet-evidence-windows/search.receipt.json
```

At **256 bytes**, the first passage of 201 bytes still fits. Now run the same query under the all-passages requirement.

```sh
node upgrade.mjs --probe --cap 256 sheet-evidence-windows/skills.v5 sheet-evidence-windows/search.receipt.json
```

The first and third fit. The second needs 313 bytes. Both versions report `[1, null, 3]`. The probe reads 57 more bytes and the command exits 1. This cap is a deliberate stress test. The default 1,600-byte setting covers all three on both readers.

## How often did the two requirements disagree?

We ran both checks on a [fixed set of 277 caller-redacted exports](delivery-index.json). Neither queries nor hit limits were edited. Thirteen empty references were held separately. All 264 nonempty cases met both requirements on 0.2.2 with 1,600-byte excerpts. Here are the 0.2.5 results.

| Original first still first | All ranges present | At least one missing |
| --- | ---: | ---: |
| Yes | 218 | 28 |
| No | 6 | 12 |

In 17 of the 18 first-position failures, the original first interval was available farther down. Recovering those takes no additional reads if the host can select the matching passage. The other case required one read for 868 bytes.

All 34 disagreements came from the same project. After grouping duplicate image, question, hit limit and interval sequences, the four counts are 179, 21, 4 and 8. The other 20 projects supplied 121 nonempty references with no disagreement at this setting. Read the [sampling limits, call costs and reproduction instructions](DELIVERY.md#replay-public-queries) before interpreting these numbers.

## What changed between releases?

The two locked readers reproduce the endpoints. In a separate diagnostic run we tried the same 277 queries at the same limits on each of five published Tools and Core combinations. We checked the ordered object IDs, ranges and excerpt bytes. With Core 6.2.4, Tools 0.2.2 and 0.2.3 covered all 264 nonempty references. Tools 0.2.4 and 0.2.5 covered 224. Switching Core to 6.2.7 with Tools 0.2.5 left the ordered results unchanged.

Look at the final term of the [worksheet question](study/RETRIEVAL.md). Earlier readers keep `ends?`. Later ones strip the punctuation. In the public sample, removing just the final question mark on 0.2.3 reproduced the ordered results of 0.2.5 in 32 of the 40 gap cases. Removing periods, commas and question marks at word ends reproduced all 40. These edited queries were separate controls. Keep the original queries for an upgrade decision.

We ran the five upgrade tests and the seven reader tests on Windows with Node 22.13.0, 22.14.0 and 24.22.1, and in an offline Linux x64 virtual machine with Node 22.14.0. To run the reader tests after both installs, use `node delivery-reader.test.mjs --study`.
