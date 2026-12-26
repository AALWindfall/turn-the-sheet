# Did the host receive the passage it needs?

A guide can stay pinned while a search starts returning a different card. Comparing today's result with yesterday's catches that change. If yesterday's result already had the wrong card, the comparison can pass anyway.

## Two green checks and a missing rule

Install the root dependencies as in the [README](../README.md). Run the following commands **separately**. All use the same image. The host has already reviewed [the first-pair card](../receipt-spots.json) as the required passage.

```sh
node proof.mjs baseline files.v5 study/tools-0.2.5.json study/tools-0.2.5.json
node proof.mjs coverage files.v5 receipt-spots.json study/tools-0.2.5.json
node proof.mjs coverage files.v5 receipt-spots.json study/short-0.2.5.json
```

| Check | Exit | Result |
| --- | ---: | --- |
| Compare the verified but unrelated result with itself | 0 | `same-read` |
| Find the reviewed passage in that result | 1 | `missing-object`. The host needs Paired observation and got Blank advances. |
| Find the reviewed passage after retrying | 0 | `covered` at position 1 |

Use a reference that **you** have reviewed, from a trusted edition. Keep it separate from candidate inputs. A receipt cannot choose your requirements.

## How to ask

```text
node proof.mjs coverage IMAGE REVIEWED CANDIDATE [ENTRY START END]
```

Both exports must pass [the same official checks](RETRIEVAL.md#compare-another-pair). By default every returned range in `REVIEWED` is required. To narrow this to one interval, use a one-based entry number and zero-based byte offsets within its original object, including `START` and excluding `END`. The interval must be nonempty and inside that entry.

- Exit **0** means every required interval is covered by a single candidate entry on the same object. Extra hits and a larger excerpt are allowed. A later `get` cannot extend a search receipt.
- Exit **1** means a different scope, an empty reference or missing bytes. `firstGap` distinguishes `missing-object` and `short-range`. The `at` array gives candidate positions in requirement order, with `null` for missing intervals.
- Exit **2** means invalid input, verification failure or an invalid interval.

The mount, principal, policy and pack metadata must match, including a publisher label if present. A changed query is flagged with `queryChanged`. A different query or ranking can still cover the same passage. Use [baseline](RETRIEVAL.md#use-it-in-a-host-or-ci) when query identity, order and the whole result list matter. A host using only the top hit must check the position it actually consumes. Coverage says nothing about which text a later prompt included.

To call this [in process](host.mjs), install both locks. Use bytes read from trusted local files, within the same [size limits](RETRIEVAL.md#compare-another-pair).

```js
import { coverageVerified } from './study/host.mjs';

const need = { entry: 1, start: 1037, end: 1200 };
const result = coverageVerified(imageBytes, reviewedBytes, candidateBytes, need);
if (!result.covered || result.at[0] !== 1) throw new Error('Hold the decision');
```

## One missing byte

[This replay](replay-one.mjs) sets the excerpt limit for **both** Tools versions. It checks every live excerpt against the corresponding image bytes, exports fresh search receipts and compares them. Run the following commands from the root.

```sh
npm ci --prefix study --ignore-scripts --no-audit --no-fund
node study/replay-one.mjs files.v5 receipt-spots.json --cap 1199 1 1037 1200
node study/replay-one.mjs files.v5 receipt-spots.json --cap 1200 1 1037 1200
```

In each run `betweenVersions.status` is `same-read`. In the first run the JSON rule at bytes [1037, 1200) lacks its closing brace. Both `requiredSpan.againstOriginal` entries report `short-range`. The next byte completes the JSON. Both now report `covered` for that interval. Neither limit covers the entire 1,346-byte card. Turn the Sheet requires the whole card. The [Python MCP check](SDK.md) shows how a host can retrieve the remaining bytes.

**Another publisher's image.** In [Knolo Clearing Netting Replay](https://github.com/newgodev/knolo-clearing-netting-replay/tree/a20a20eea880bb01ceaaa8f6bf95e3c3ca66618d/proof) the third entry includes the number `40`. A locally imposed 180-byte cap leaves only the first digit. The next byte completes the number. The example below checks just the specified line content, excluding its line break. A clearing decision would require additional evidence.

```sh
python -I study/public.py fetch --case 6
python -I study/public.py check --case 6 --cap 180 3 158 181
python -I study/public.py check --case 6 --cap 181 3 158 181
```

Only `fetch` accesses GitHub. See the [pinned public examples](PUBLIC.md). Both cap experiments report observations and exit 0 on a successful run. Use the `coverage` command for CI exit codes.

## When the first change and the first gap differ

In a follow-up analysis we treated each nonempty original list in the [question mark experiment](PUBLIC.md#what-changed) as a hypothetical requirement. The authors did not select these requirements. After our edit, Tools 0.2.2 covered all original ranges for 109 of 120 nonempty lists and Tools 0.2.5 for all 120. One empty original provided no requirement.

Of the 56 changed lists, 43 had extra trailing entries and two had reordered entries. Those 45 still contained all the original passages. Ten omitted everything and one lost a passage among other results. Repeat `fetch` and `check` in [the public runner](PUBLIC.md#try-a-public-example) with each case number.

| Case | Positions of the original passages after adding `?` on 0.2.2 | What to inspect |
| ---: | --- | --- |
| 1 | `[1]` | A second hit is extra. |
| 14 | `[1, 2, 3, 5, null]` | The first difference is at 4. The fourth passage moved. The fifth is missing. |
| 20 | `[2, 1, 3, 4, 5, 6, 7, 8]` | A host reading the whole list can find all eight. A host reading only position 1 sees a different passage. |
