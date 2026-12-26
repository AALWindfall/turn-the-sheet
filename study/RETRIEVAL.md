# A question mark changes which rule comes first

A caller needs the two positions to ask about. An image pin fixes the nine guide cards. Does the same English question still find the same rule after a tool upgrade?

Open **Knolo receipts** in [Turn the Sheet](../Turn-the-Sheet.html) or see [the comparison](../lookups.png). Compare the last term, first hit and byte range. Switch to **Short query** to see what the checker uses. **Control question** changes the plan while keeping the same answer. The page reads six embedded files. The commands below verify them and can also repeat the live searches.

| Text sent unchanged to both tools | Tools 0.2.2 | Tools 0.2.5 | Comparison |
| --- | --- | --- | --- |
| Which paired observation can test both ends? | [`ends?` → Paired observation](tools-0.2.2.json) | [`ends` → Blank advances](tools-0.2.5.json) | `review-return` |
| paired observation | [Paired observation](short-0.2.2.json) | [Paired observation](short-0.2.5.json) | `same-read` |
| Can counting drift by one cell? | [`cell?` → Counting drift](control-0.2.2.json) | [`cell` → Counting drift](control-0.2.5.json) | `review-plan` |

Both full-question receipts verify against [one image](../pin.json). The second card explains blank cells. It cannot tell a caller how to choose the paired sites. In this application, **hold the result, ask for `paired observation` and check the returned section**. The host checks its identity, complete content and rule structure before letting it choose a position. [The original search questions](https://github.com/AALWindfall/turn-the-sheet/blob/9dd89d31ffe9fb2c26ae692e16660d0734c98616/proof.mjs) predate this experiment.

## Verify the saved comparison

From the repository root, with Node 22.13+ and npm, run

```sh
npm ci --ignore-scripts --no-audit --no-fund
node proof.mjs compare
```

The command checks all six files against [their digests](reads.json), verifies and cites each with Knolo CLI 6.2.11 and compares every returned range against a saved guide lookup. The first comparison should report `changes` of `["plan","hits","returned"]` and `firstDifference` of `1`. The two controls should report `same-read` and `review-plan`.

For an independent check of one side, run

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify study/tools-0.2.5.json --pack files.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite study/tools-0.2.5.json --pack files.v5
```

### Changing the image or the verifier

We checked the seven original bundles in [the first edition](https://github.com/AALWindfall/turn-the-sheet/tree/cd8735a3eab317961294daa8e0c14cc068a7aba6) and all 15 here with CLI 6.2.11 and 6.2.13 on Windows. For each bundle and CLI version, we ran both `verify` and `cite`, first with its own image and then with the other edition's image. All 88 matching calls succeeded. All 88 mismatches failed. Mixing an earlier paired-observation bundle into a fresh three-file transfer also failed the host audit.

This tests verification of existing reads. Replacing the search stack and asking a *new* question is a separate experiment.

## Repeat the live searches

Keep the root installation. Install the separate [study lockfile](package-lock.json) and run

```sh
npm ci --prefix study --ignore-scripts --no-audit --no-fund
node proof.mjs readers
```

The [runner](readers.mjs) starts two local Knolo MCP servers over stdio in turn, each with a fresh audit directory. Both use Core 6.2.4, MCP 0.2.4 and MCP SDK 2.3.1. Only `@knolo/tools` changes in the search stack, from 0.2.2 to 0.2.5. The mount, caller, policy, query text and `limit: 1` stay fixed. The same root CLI exports caller-redacted bundles and verifies and cites each nonempty search. For the six examples above, the new export must reproduce the saved bytes except for receipt ID, timestamp and elapsed time.

| Probe set | Searches per tool | Outcome across the two tools |
| --- | ---: | --- |
| Pre-existing consumer questions | 9 | 1 different first card, 7 plan changes with the same return, 1 unchanged |
| Fixed guide phrases | 9 | All 9 unchanged |
| Unrelated controls | 2 | All 4 calls empty |

That makes 40 searches and 36 verified and cited results. [Upstream punctuation handling](https://github.com/HiveForensics-AI/knolo-core/pull/548) explains why a term can change. This small regression set measures one guide and these exact releases. It cannot rank search quality in general. The version labels come from the installations used for capture. A receipt alone cannot establish which program produced it.

## Compare another pair

Use a trusted local V5 image up to 32 MiB and two UTF-8 `knolo-receipt-bundle-v1` files of type `openclaw-knolo-query-v1`, at most 1 MiB each. This command requires caller redaction, an allow decision and record-and-replay verification for both files against that same image. Use ordinary files. For example, substitute your three paths in

```sh
node proof.mjs compare files.v5 study/tools-0.2.2.json study/tools-0.2.5.json
```

The command snapshots the inputs locally, runs Knolo `receipt verify` and `receipt cite` on each snapshot and [compares the recorded fields](../receipt-diff.mjs). It prints status, changed field names, first differing returned entry (one-based or `null`), `sameRead` and both citations. The three-path form omits the raw queries, caller names and file paths from its output. Keep original bundles private when the text, principal, policy or timing is sensitive.

Read the pairs in `details` as [before, after]. `limits`, `hits` and `returned` give the plan limits and list lengths. `firstTermDifference` and `firstHitDifference` locate differences in the ordered plan terms and hits, starting at 1. A null term index can also mean there are no comparable term lists. `returnChange` distinguishes a changed object, a changed byte range, an added or removed tail and other entry changes. These fields describe the records, without inferring why they differ.

| Status, in priority order | Meaning |
| --- | --- |
| `different-context` | Pack metadata, mount ID, principal, policy or query text differs. Resolve this before attributing a change to the tool. |
| `review-return` | Ordered hits or returned objects or ranges changed. Inspect what the application consumed. |
| `empty` | Neither read returned a passage. No positive match is established. |
| `review-plan` | Matching mode or plan changed with the same nonempty hits and returned ranges. |
| `same-read` | Same context, plan, matching mode, hits and nonempty returned entries. |

A valid comparison exits 0 even if the reads differ. Inspect `status` when using it in a script. Unsupported or unverifiable inputs exit 2. Receipt IDs, timing and citation digests may differ with the same read. A matching read cannot establish relevance, correct use by a client or the state of the paper.

## Try a second image from a different publisher

[Knolo Clearing Netting Replay by newgodev](https://github.com/newgodev/knolo-clearing-netting-replay/tree/a20a20eea880bb01ceaaa8f6bf95e3c3ca66618d/proof) includes a deliberate truncation example. Save just `edition-b.v5`, `edition-b-truncated.receipt.json` and `edition-b.receipt.json` from that pinned directory under a local folder called `example`. No external code is needed. The image SHA-256 is `57771a07883990d07b245938f4f6eba89d94e3de94426757b1450007219c9805`.

```sh
node proof.mjs compare example/edition-b.v5 example/edition-b-truncated.receipt.json example/edition-b.receipt.json
```

Here the first two returned entries agree. The limit changes from 2 to 5, and the second receipt has a third entry. Look for `review-return`, `firstDifference: 3`, `details.returned: [2, 3]` and `details.returnChange: "added"`. Swap the files and the first difference is still 3, with `"removed"`. The comparison identifies a change in the read. The publisher's own application determines which passages a clearing decision requires.
