# Does an upgrade change what a host reads?

Keep an image fixed and start with one real search. A host using several passages can miss a change even if it compares the first hit and the number of hits. [Case 14](#try-a-public-example) demonstrates this on another publisher's image.

## Start with one receipt

From the project root use Node.js 22.13+ and install the two locked environments. Only installation and the optional `fetch` step below need network access on a new machine.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm ci --prefix study --ignore-scripts --no-audit --no-fund
node study/replay-one.mjs files.v5 study/tools-0.2.2.json
```

Look at `originalTo022`, `originalTo025` and `betweenVersions`. The first matches. The new tool returns a different object at position 1. To try another pack, substitute one trusted local V5 image and one caller-redacted [query export](RETRIEVAL.md#compare-another-pair) with a plan limit of 1–1,000. Keep sensitive inputs local. Use `--question` only to run an extra experiment that appends a literal ASCII `?`.

[The script](replay-one.mjs) calls `KnoloOpenClawService` in each locked version of Tools. It mounts one image at a time using the recorded mount ID, principal, policy and pin. It reuses the recorded query and effective limit, with agent ID `reader`, `maxHits` at least 8 and at least the requested limit, and `maxExcerptBytes` of 1,600. It exports each fresh receipt through CLI 6.2.11 and [verifies and cites it](host.mjs) in process. It prints structural comparisons, then removes the temporary audit files. Unsupported inputs or failed checks exit 2. For the separate stdio MCP experiment see [the nine-card guide](RETRIEVAL.md).

## Try a public example

Use Python 3.9+ with its standard library. `fetch` contacts GitHub. `check` is offline. Run the commands in pairs.

```sh
python -I study/public.py fetch --case 14
python -I study/public.py check --case 14
```

The [original case](https://github.com/johnhagg/mcp-agent-security-pack/tree/78b6384ba05df204947a74357aa18721e7a5bfa6/verification) gives the same five entries on both tools. After we add a question mark, both still give five. The first three agree. One passage drops out and a new one enters. Look for `14 same-read review-return [5, 5] 4`. The [coverage check](COVERAGE.md#when-the-first-change-and-the-first-gap-differ) maps the original entries to `[1, 2, 3, 5, None]` on 0.2.2.

| Case | Public source | Result after adding a question mark, Tools 0.2.2 → 0.2.5 |
| ---: | --- | --- |
| 1 | [Fold Check](https://github.com/dinhkhang199/fold-check-knolo/tree/c5b249faa9bfffe3e1ba537e7489cae8ade8f270/evidence) | 2 → 1, first passage unchanged |
| 14 | [MCP Agent Security Pack](https://github.com/johnhagg/mcp-agent-security-pack/tree/78b6384ba05df204947a74357aa18721e7a5bfa6/verification) | 5 → 5, first difference at 4 |
| 16 | [GlyphTrail](https://github.com/Zzzz-0326/glyphtrail/tree/6896ae6fdc9d22862deef6fc179c674d77196fe4/proof) | 0 → 12 |
| 20 | [RRULE](https://github.com/traxtercerva/knolo-pack-rrule-rfc5545/tree/c9c7b85fcadc4aa70d0d980bb9dcf9686c0a3a0b/verification) | 8 → 8, first two passages exchange places |

Omit `--case 14` for case 1. Use `--all` on both commands to repeat all 121 cases. An optional `--cache DIR` selects a different local data directory.

[The index](public-index.json) lists repository, revision, paths, digests and comparison expectations. [The downloader](public.py) requests one fixed archive per selected project, reads it in memory, and stores only the named V5 and JSON files after SHA-256 checks in `sheet-evidence-public/`. It runs no publisher code. The files remain under their publishers' terms. A missing archive or digest mismatch stops the run. A fresh `--all` fetch used 25 archives, 35 image files and 121 receipts. The check repeats four local searches per case and checks the original controls and expected differences.

## What changed

We began with a convenience sample of 131 verifiable caller-redacted query bundles from 27 other projects and 37 images. Grouping by repository, image, query, limit, principal and policy left 123 cases. Including mount ID kept the count at 123.

* **Original input.** Both versions of Tools agreed on all 123 cases, including one empty result. Both reproduced 121 of the original reads. The remaining [two structured queries](#two-structured-queries) reproduce in Core. Passing the whole expression to a text search changes its meaning.
* **Controlled change.** None of the original inputs exercised the [punctuation change](https://github.com/HiveForensics-AI/knolo-core/pull/548). For the 121 reproducible text cases, we ran a second experiment, with the original text and with one question mark appended. These cases cover 112 distinct query strings across 35 images from 25 projects. The added punctuation is our intervention.

| Comparison across 121 cases | Plan changed | Ordered hits changed | Returned entries changed | First entry changed, including empty |
| --- | ---: | ---: | ---: | ---: |
| 0.2.2 → 0.2.5, original | 0 | 0 | 0 | 0 |
| 0.2.2 → 0.2.5, with `?` | 106 | 56 | 56 | 12 |
| Within 0.2.2, original → with `?` | 106 | 56 | 56 | 12 |
| Within 0.2.5, original → with `?` | 0 | 0 | 0 | 0 |

These are field comparisons. The last two rows change the query and therefore always get `different-context`. The original capture runs separately used CLI export, verify and cite for 262 fresh receipts in the first experiment (131 × 2 before grouping) and 484 in the second (121 × 4).

Of the 56 changed lists, **44 had the same first entry**. The first difference was at position 1, 2, 3 or 4 in 12, 41, 2 and 1 cases respectively. Ten empty lists became nonempty. In two other cases the same passages came back in a different order. Of the remaining 65 cases, 49 had a plan warning, 15 ended in a quoted phrase and stayed equal, and one stayed empty.

Tools 0.2.5 was stable under this particular punctuation edit. This experiment cannot estimate how often users make that edit, rank relevance, or infer the original authors' intent. A recorded plan does not identify the original software or all of its settings.

## Two structured queries

Keep the query language with the text. These two bundles record EQL of the form `FROM chunk SEARCH "…" LIMIT 5`. For each saved query, Core 6.2.4 reproduced the entire `queryResult` including its plan and ordered hits. Sending that exact expression through the text search also searches for words such as `chunk` and `limit`.

```sh
python -I study/public.py fetch --eql
python -I study/public.py check --eql
```

| Original export | Original hits | Original delivery | Whole expression as text | Search term alone |
| --- | ---: | --- | ---: | ---: |
| [Agent Security](https://github.com/Matheus3246/knolo-agent-security-pack/blob/33438fc2fb6d3402ac87fedcbc1011f2bee0fffd/verification/receipts/query-receipt-redacted.json) | 1 | 1 passage, bytes [0, 160) | 4 passages | 1 passage |
| [Agent IR](https://github.com/Matheus3246/knolo-agent-ir-composed-pack/blob/daa69e63f14071051e1a18240cbb0e77e916d6c2/verification/receipts/query-receipt-redacted.json) | 2 | 1 passage, bytes [0, 180) | 3 passages | 2 passages |

The last two columns count returned entries. Both versions agreed. Searching for the recorded `plan.search` alone recovered the ordered object IDs and covered each original range. It produced a different plan and returned more bytes. The original receipt does not identify all the client's delivery settings. The explicit `--eql` check accepts only these simple identifier searches. It makes no general translation between query languages. These controls are separate from `--all` and the 121-case totals.
