# How many search results should the next reader see?

A team upgrades Knolo Tools from 0.2.2 to 0.2.5. It reads up to three results per question. Both versions pass **42 of 50** checks. Can the team keep the same limit?

[Download the comparison](https://github.com/AALWindfall/turn-the-sheet/raw/refs/heads/main/Reading-window.html) and open the saved HTML in Edge or Firefox. It works offline in English and Chinese. Select **35** and then **30**. You can also tab into the questions, move with the arrow keys and press Enter to select. Increase the new limit from **3** to **4**. The old successes all survive and the new one stays.

| What the question needs | Old, up to 3 | New, up to 3 | New, up to 4 |
| --- | --- | --- | --- |
| Q35 · Invalid baseline request | 3rd, 644 B | Missing | 4th, 644 B |
| Q30 · Surviving call | Missing | 2nd, 583 B | 2nd, 583 B |
| Total passing questions | 42 | 42 | 43 |
| Previously passing questions lost | — | 1 | 0 |
| Excerpt bytes returned for all 50 | 88,142 | 86,221 | 103,436 |

Try **1 → 1**. The total improves from 38 to 39 while Q12 loses its section. Try **8 → 4**. All 43 old passes survive with 46,407 fewer excerpt bytes, about 31%. These are text counts for this plan. Timing, token use and answer quality require other measurements.

The [ChangeProof author](https://github.com/jajazpua/ChangeProof/tree/2dda2e478dc3444a85d601c6a4fe0eeecadcd7a0/pilots/knolo-294/search) fixed the questions and target sections before their study. We compare **raw searches** and require the entire target section within the selected limit. The original study scored the first hit and also evaluated a separate ranking policy. We use neither that policy nor its scores. At 8 → 4 both readers pass 39 of 40 section checks and 4 of 10 no-hit controls. Q10 and six controls remain unmet. These hand-written questions cover one document.

**Want to write a question before searching?** The [local search lab](LAB.md) runs both readers in a browser and makes new receipts. This page's 50-question viewer compares recorded runs and accepts reports.

## Run the small case first

From the root of the [project ZIP](https://github.com/AALWindfall/turn-the-sheet/archive/refs/heads/main.zip), use Node.js 22.13+ and npm. Install both locked readers once. The checks then run locally.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm ci --prefix study --ignore-scripts --no-audit --no-fund
npm run upgrade-check
node read-window.mjs files.v5 policy.json window-plan.json --keep worksheet-run
```

The [plan](window-plan.json) checks three questions at three limits with both readers. That produces **18 searches**. Open `worksheet-run/report.json` in the viewer. The plan selects 1 → 2, which passes. Set both limits to 1. The old reader found the paired rule first. The new one needs the second result. A second question needs bytes 170 through 198 about a blank cell. A third should return nothing. The **Braille worksheet** tab starts at 1 → 1 to show the loss.

### Hand a run to another reviewer

`--keep` needs a new directory. It saves each caller-redacted export and writes `report.json` last. Save the 64-digit SHA-256 printed to standard error with your review decision, separately from the folder. A second reviewer can recheck the files with the same inputs. Replace `REPORT_SHA256` with that saved value.

```sh
node read-window.mjs files.v5 policy.json window-plan.json --recheck worksheet-run REPORT_SHA256
```

The check pins the exact report, derives filenames from the approved plan, verifies and cites every saved file, and searches again. It compares search plans, ordered hits, returned ranges, per-task decisions and the entire matrix. Fresh IDs and timestamps may differ. The digest identifies reviewed bytes only when the reviewer trusts the supplied digest. It does not identify an author.

## Reproduce all 50 questions

Download and extract the [pinned ChangeProof archive](https://github.com/jajazpua/ChangeProof/archive/2dda2e478dc3444a85d601c6a4fe0eeecadcd7a0.zip). In the commands below replace `PILOT` with its `pilots/knolo-294` directory. Quote paths with spaces. The runner reads [five pinned data files](replay-changeproof.mjs) and executes no code from the pilot.

```sh
node replay-changeproof.mjs PILOT study-run
node replay-changeproof.mjs PILOT --recheck study-run REPORT_SHA256
```

The first command prints the digest for the second one. With a folder, the script also checks the viewer’s 2,247 displayed excerpt positions and sizes against the exports. The runner reproduces all 50 of the author's raw result roots at limit 8 with Tools 0.2.2, then checks the comparison. **A correct reproduction exits 0 because the 3 → 3 upgrade is stopped as expected.** Open `study-run/report.json` to compare its recorded fields with the embedded study. You can omit `study-run` on the first command to run without keeping exports.

Fifty questions × eight limits × two readers gives 800 searches. The 64 table cells pair measured runs. Even if one result list looks like the beginning of another, a different limit changes the search plan. Every search gets its own export, local verification and citation with Knolo CLI 6.2.11 and Core 6.2.4. The runner compares returned bytes to the pinned V5 image. A receipt can verify even if a question fails.

## Start from the actual words

You can write a [question file](questions.json) without object IDs or offsets. Choose a quote you need before looking at search results. One of the worksheet tasks asks for the exact sentence `A blank advances by one cell.` You can instead require a whole chunk containing a phrase, as in [the Windows questions](windows-questions.json).

```sh
node pin-passages.mjs files.v5 policy.json questions.json new-plan.json
node pin-passages.mjs files.v5 policy.json questions.json --check new-plan.json
node read-window.mjs files.v5 policy.json new-plan.json --keep new-run
```

Review the files, principal, query, limits and resolved ranges before running. `--check` compares the plan as parsed JSON. `--recheck` needs the exact original bytes of the saved plan, including whitespace. Keep that file. A semantically equivalent file with different formatting will fail the digest check.

| Field on a passage | Effect |
| --- | --- |
| `quote` | Exact, nonempty text from one chunk. Unicode composition and line breaks are significant. |
| `prefix`, `suffix` | Optional adjacent text to locate one of several identical passages. Neither counts towards delivery. |
| `whole: true` | Require the entire chunk containing that occurrence. |
| `byRank` | Optional latest acceptable position, starting at 1. |

The locator verifies the image and policy and checks both query and read access before scanning the chunks. Repeated and overlapping matches need disambiguation. It cannot join adjacent chunks. It handles up to 1,000 chunks. Use explicit IDs for larger images. The input image limit is 32 MiB. The policy, questions and resulting plan each have a 1 MiB limit. Use UTF-8 without a BOM for the policy. This tool never rewrites the supplied image or policy.

For a complete [lab export](LAB.md) with every new result passing, [check the entire plan at a host](RECEIVE.md). This includes new successes and explicit no-hit controls.

For a caller-redacted export that has already been rechecked, append `--review 1 mcp new-review.json` to the `--recheck` command. This requires an old passing text case. It uses the new limit and never grants extra probes. See [the host exercise](LAB.md#check-the-same-requirement-through-a-host).

## Set your own requirements

For an upgrade of the same image and policy, copy [window-plan.json](window-plan.json). Review the purpose of each question before running. If you want to preserve every range in existing receipts, use [the receipt comparison](UPGRADE.md) instead.

- Pin the exact image and policy bytes with `sha256` and `policySha256` in lowercase hex. Set `stateRoot`, the local `imageId` and the authorized policy `principal`. Use regular files and UTF-8 JSON. Explicit plans also require query and read permission for chunks.
- Choose `limits` in ascending order, up to 16 distinct positive hit counts through 1,000. Set `before` and `after` to two entries in that list, or the same entry. Set the per-hit `maxExcerptBytes` from 1 through 65,536.
- Give each case a unique short `id` (1–48 ASCII letters, digits, underscores or hyphens) and a nonempty `query` in normalized NFKC form with single spaces and no outer whitespace. The query limit is 4,096 UTF-8 bytes.
- Use `"need": "empty"` when even one hit would be a failure. If tokenization drops every search term, that control cannot pass. Otherwise require one or more passages by object ID. Omit both offsets for the whole object. For a span, use zero-based UTF-8 byte offsets with an exclusive end. Set `byRank` to require a position from 1 through 1,000. All passages must pass together.

```sh
node read-window.mjs IMAGE POLICY PLAN
node read-window.mjs IMAGE POLICY PLAN --require-all
```

| Exit | Meaning for read-window.mjs |
| --- | --- |
| 0 | The chosen limits retain every old pass with a working baseline. With `--require-all`, every new task must also pass. |
| 1 | A complete report explains why the upgrade stopped. |
| 2 | Input, installation, search, verification or output error. There is no valid new report. |

A mixed plan needs at least one successful old text question. An all-empty plan needs at least one successful old control. `firstRetaining` is the smallest tested new limit keeping every old pass for the chosen old limit. `firstPassing` also applies the requested strictness. Either can be `null`. When checking a strict run, repeat `--require-all`. Changing the view does not change a saved decision.

A backed-up receipt can verify even if the corresponding service dropped a leading UTF-8 BOM from an excerpt. The live comparison checks the actual bytes and stops on this difference. If the first character cannot fit under a tiny byte budget, start a separate test with at least four bytes.

**Privacy and size.** The viewer reads a local report up to 16 MiB and recomputes its totals. It cannot replace receipt verification. Reports include task IDs, counts, ranks and hashes. Exports can include the question, principal, policy, object IDs and every returned range, even after caller redaction. Use a private directory. A failed copy can leave partial files. Trust only a completed run with its recorded digest. The CLI accepts a 32 MiB image, a 1 MiB policy, a 1 MiB plan, up to 256 cases and 64 spans per case. Recheck accepts 64 MiB reports and 16 MiB per receipt. Start small and split large plans by question.

## Credits

Questions, section keys, English titles and original raw records come from [jajazpua’s ChangeProof pilot](https://github.com/jajazpua/ChangeProof/tree/2dda2e478dc3444a85d601c6a4fe0eeecadcd7a0/pilots/knolo-294) under [Apache-2.0](https://github.com/jajazpua/ChangeProof/blob/2dda2e478dc3444a85d601c6a4fe0eeecadcd7a0/pilots/knolo-294/LICENSE). Turn the Sheet adds the Chinese labels, two-reader measurements, comparison logic and offline display. We ran the comparison independently.

[Back to Turn the Sheet](README.md) · [License](LICENSE)
