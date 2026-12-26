# A question mark changes which rule comes first

A caller needs the two positions to ask about. An image pin fixes the nine guide cards. Does the same English question still find the same rule after a tool upgrade?

Choose **Replay the search** in [Turn the Sheet](../Turn-the-Sheet.html). The browser shows three fixed pairs of saved searches. Follow **Try “paired observation” → Check the simulated paper**, then expand **Four searches behind this replay**. See [the first result](../lookups.png), [the recovery](../short.png) and [the paper decision](../recovered.png). The browser checks embedded digests and reads the card bytes from its copy of the V5. Use the CLI below for receipt verification. For your own files use [the comparison](#compare-another-pair) or [the Node adapter](#use-it-in-a-host-or-ci).

| Text sent unchanged to both tools | Tools 0.2.2 | Tools 0.2.5 | Comparison |
| --- | --- | --- | --- |
| Which paired observation can test both ends? | [`ends?` → Paired observation](tools-0.2.2.json) | [`ends` → Blank advances](tools-0.2.5.json) | `review-return` |
| paired observation | [Paired observation](short-0.2.2.json) | [Paired observation](short-0.2.5.json) | `same-read` |
| Can counting drift by one cell? | [`cell?` → Counting drift](control-0.2.2.json) | [`cell` → Counting drift](control-0.2.5.json) | `review-plan` |

Both full-question receipts verify against [one image](../pin.json). The top result with 0.2.5 explains blank cells. It cannot tell a caller how to choose the paired sites. In this application, **hold the result, ask for `paired observation` and check the returned section**. The host checks its identity, complete content and rule structure before letting it choose a position. [The original search questions](https://github.com/AALWindfall/turn-the-sheet/blob/9dd89d31ffe9fb2c26ae692e16660d0734c98616/proof.mjs) predate this experiment.

## Verify the saved comparison

From the repository root, with Node 22.13+ and npm, run

```sh
npm ci --ignore-scripts --no-audit --no-fund
node proof.mjs compare
node proof.mjs recover
```

`compare` checks all six files against [their digests](reads.json), verifies and cites each with Knolo CLI 6.2.11 and compares every returned range against a saved guide lookup. The first comparison should report `changes` of `["plan","hits","returned"]` and `firstDifference` of `1`. The two controls should report `same-read` and `review-plan`.

`recover` first verifies and cites the nine saved guide queries and six comparison queries. It reconstructs each card from the pinned image and checks the recorded query, role, policy, pin, complete byte range, object ID and guide section. Follow `recovery[].trace`. Each step names its query, action, object, byte range, receipt ID, bundle digest and file.

| Duty | Saved route for 0.2.2 | Saved route for 0.2.5 |
| --- | --- | --- |
| Find the first pair | [Use the paired rule](tools-0.2.2.json) | [Reject the blank rule](tools-0.2.5.json) |
| Retry once if needed | No retry | [Use the paired rule](short-0.2.5.json) |
| Select another pair | [Fixed crosscheck](../receipt-cross.json) | Same saved crosscheck |
| Check counting errors | [Use the drift rule](control-0.2.2.json) | [Use the drift rule](control-0.2.5.json) |

Only a complete but irrelevant first card permits the retry. Failed verification, missing bytes or a wrong second result stop the exercise. The [host](../recovery.mjs) takes site selection and stopping rules from the three accepted sections. No target is given to the position selector. In the simulated paper trial both pairs vote `scan`. The extra observation at cell 1, site 4 contradicts either order. Expect `marks` of `011000`, `decision` of `conflict` and a null front comparison.

This saved example shares one fixed crosscheck across both routes. The live run below retrieves it separately on each server. The ordinary [two-reader workflow](../VERIFY.md#two-people-one-strip) always asks three fixed phrases. Searches that retrieve the same card can have different receipts.

For an independent check of one side, run

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify study/tools-0.2.5.json --pack files.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite study/tools-0.2.5.json --pack files.v5
```

### Changing the image or the verifier

We checked the seven original bundles in [the first edition](https://github.com/AALWindfall/turn-the-sheet/tree/cd8735a3eab317961294daa8e0c14cc068a7aba6) and all 18 here with CLI 6.2.11 and 6.2.13 on Windows. The current set contains the 15 embedded in the page and three [additional app-server exports](WORDING.md). For each bundle and CLI version, we ran both `verify` and `cite`, first with its own image and then with the other edition's image. All 100 matching calls succeeded. All 100 mismatches failed. Mixing an earlier paired-observation bundle into a fresh three-file transfer also failed the host audit.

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

That makes 40 searches and 36 verified and cited results. In the two decision paths we also call `knolo_get` three times and four times respectively. Each full read must match both the returned search range and the image content. The live host decides whether to retry before checking version-specific snapshots. Compare `recovery` with `recover` above. Queries, objects, ranges, actions and decisions must match. Live `receipt` entries have fresh IDs and digests and no saved filename. A search receipt does not attest to a later `get` call.

[Upstream punctuation handling](https://github.com/HiveForensics-AI/knolo-core/pull/548) explains why a term can change. This small regression set measures one guide and these exact releases. It cannot rank search quality in general. The version labels come from the installations used for capture. A receipt alone cannot establish which program produced it.

## Compare another pair

Use a trusted local V5 image up to 32 MiB and two UTF-8 `knolo-receipt-bundle-v1` files of type `openclaw-knolo-query-v1`, at most 1 MiB each. This command requires caller redaction, an allow decision and record-and-replay verification for both files against that same image. Use ordinary files. For example, substitute your three paths in

```sh
node proof.mjs compare files.v5 study/tools-0.2.2.json study/tools-0.2.5.json
```

The command snapshots the inputs locally, runs Knolo `receipt verify` and `receipt cite` on each snapshot and [compares the recorded fields](../receipt-diff.mjs). It prints status, changed field names, first differing returned entry (one-based or `null`), `sameRead` and both citations. The three-path form omits raw queries, caller names, file paths and optional `--pack-ref` labels from its output. The labels still count in the comparison. Object key order is immaterial. Arrays are compared in order, including policy rules, even if two rule orders have equivalent effects. Keep original bundles private when the text, principal, policy or timing is sensitive.

Read the pairs in `details` as [before, after]. `limits`, `hits` and `returned` give the plan limits and list lengths. `firstTermDifference` and `firstHitDifference` locate differences in the ordered plan terms and hits, starting at 1. A null term index can also mean there are no comparable term lists. `returnChange` distinguishes a changed object, a changed byte range, an added or removed tail and other entry changes. These fields describe the records, without inferring why they differ.

| Status, in priority order | Meaning |
| --- | --- |
| `different-context` | Pack metadata, mount ID, principal, policy or query text differs. Resolve this before attributing a change to the tool. |
| `review-return` | Ordered hits or returned objects or ranges changed. Inspect what the application consumed. |
| `empty` | Neither read returned a passage. No positive match is established. |
| `review-plan` | Matching mode or plan changed with the same nonempty hits and returned ranges. |
| `same-read` | Same context, plan, matching mode, hits and nonempty returned entries. |

A valid comparison exits 0 even if the reads differ. Inspect `status` when using it in a script. Unsupported or unverifiable inputs exit 2. Receipt IDs, timing and citation digests may differ with the same read. A matching read cannot establish relevance, correct use by a client or the state of the paper.

## Use it in a host or CI

Use `baseline` to stop a job on changed reads. Run these examples individually. They use only the root install.

```sh
node proof.mjs baseline files.v5 study/short-0.2.2.json study/short-0.2.5.json
node proof.mjs baseline files.v5 study/control-0.2.2.json study/control-0.2.5.json
node proof.mjs baseline files.v5 study/tools-0.2.2.json study/tools-0.2.5.json
```

| Exit | Action |
| ---: | --- |
| 0 | Pass a nonempty `same-read`, or pass with `warning: true` for `review-plan`. A limit change alone can produce this warning if all hits and returned entries are identical. |
| 1 | Hold `different-context`, `review-return` or `empty`. The third command above should take this path. |
| 2 | Check the inputs and installation. The comparison did not succeed. |

**Two copies of the same wrong card will pass.** Try supplying `study/tools-0.2.5.json` twice. A pair of identical short excerpts can also pass. Use [coverage](COVERAGE.md) to check against a reviewed passage and decide whether it fits the task. The [Python MCP client](SDK.md) demonstrates the difference between a 256-byte excerpt and a complete card.

To run in process, install both locks and run `npm run host`. The [adapter](host.mjs) imports the official `citeReceiptBundle` from `@knolo/tools@0.2.5`. Its local dependencies are [receipt-diff.mjs](../receipt-diff.mjs), [baseline.mjs](../baseline.mjs) and [coverage.mjs](../coverage.mjs). Save this example as `check.mjs` in the project root. Run `node check.mjs files.v5 study/tools-0.2.2.json study/tools-0.2.5.json`.

```js
import { readFileSync } from 'node:fs';
import { compareVerified, checkBaseline } from './study/host.mjs';

try {
  const paths = process.argv.slice(2);
  if (paths.length !== 3) throw new Error();
  const comparison = compareVerified(...paths.map(path => readFileSync(path)));
  const decision = checkBaseline(comparison);
  console.log(decision, comparison.details);
  process.exitCode = decision.pass ? 0 : 1;
} catch {
  console.error('Check the local image and both query receipts.');
  process.exitCode = 2;
}
```

Pass the original bytes as `Buffer` or `Uint8Array`. Reformatting JSON changes the digest. Use `checkBaseline` on the return value of `compareVerified` in the same process. Do not trust a third party's verdict JSON. The adapter reads no files itself and emits no query logs. The example assumes local files of known size.

Have only one export? [Replay it with two versions](PUBLIC.md).

Have a client that starts with a free-form query? [Compare 24 agent-written searches](WORDING.md) and measure the excerpt bytes spent on each retrieval strategy.

## Try a second image from a different publisher

[Knolo Clearing Netting Replay by newgodev](https://github.com/newgodev/knolo-clearing-netting-replay/tree/a20a20eea880bb01ceaaa8f6bf95e3c3ca66618d/proof) includes a deliberate truncation example. Save just `edition-b.v5`, `edition-b-truncated.receipt.json` and `edition-b.receipt.json` from that pinned directory under a local folder called `example`. No external code is needed. The image SHA-256 is `57771a07883990d07b245938f4f6eba89d94e3de94426757b1450007219c9805`.

```sh
node proof.mjs compare example/edition-b.v5 example/edition-b-truncated.receipt.json example/edition-b.receipt.json
```

Here the first two returned entries agree. The limit changes from 2 to 5, and the second receipt has a third entry. Look for `review-return`, `firstDifference: 3`, `details.returned: [2, 3]` and `details.returnChange: "added"`. Swap the files and the first difference is still 3, with `"removed"`. The comparison identifies a change in the read. The publisher's own application determines which passages a clearing decision requires.
