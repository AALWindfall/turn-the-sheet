# Will the host still deliver the rule?

**[Run the teacher’s task](https://turn-the-sheet.frankpistachio8.chatgpt.site/lab/#two-packs)** · [Windows task](https://turn-the-sheet.frankpistachio8.chatgpt.site/lab/#two-packs-windows) · [Use your own files](LAB.md#ask-your-own-question)

In the lab, choose **Two packs → Compare scopes**. Save the ZIP and both digests before changing the questions. A classroom assistant reads the first two hits. It needs the worksheet rule by then. It also expects no result for a Git question. Two packs are available to the same reader, in the order Windows (`skills`), worksheet (`slate`).

| Requirement | Search both | Request only the worksheet |
| --- | --- | --- |
| Find the complete rule by hit 2 | Hit 4, all 163 required bytes present | Hit 2, all 163 present |
| Find the sentence on blank cells | Hit 1 | Hit 1 |
| Leave `CRLF fixtures?` unanswered | Two Windows hits | Zero hits |
| Checks passed | **1/3** | **3/3** |

The limit is two **per image**. The first response contains two Windows results before the two worksheet results. The receiver can verify every receipt and still miss the rule. A Git result is legitimate in a general search. This task explicitly asks for none.

Try the **quokka** control. Both sources stay silent on that question, yet the rule still ranks fourth. The broad search now passes 2/3. Or switch to the Windows task. The upgraded reader gains a Git passage, but a search across both packs returns a worksheet hit for `blank advances width`. The entire plan passes when the request selects Windows alone. Neither test edits the configuration.

点「比较检索范围」。只看前两条时，两份资料一起查会把完整规则挤到第 4 条，还会给应当留空的问题返回两条结果。保持两份资料挂载，只请求盲文练习，三题全部通过。可换一道对照题，单独观察名次的影响。

## Try the published MCP server

Use Turn the Sheet 1.13.0, Node.js 22.13+ and npm. For a lab ZIP, match the version in its `README.txt`. Use [1.12.0](https://github.com/AALWindfall/turn-the-sheet/tree/502224e22f7ea22b8ddc10cf4e6a5a665783b6b6) for a 1.12.0 export or [1.11.0](https://github.com/AALWindfall/turn-the-sheet/tree/727db16c8ff20662a5a5525900a141a2fbab9400) for a 1.11.0 export. From the project root, install the two locked readers. No browser download or other repository is needed for this experiment.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm ci --prefix study --ignore-scripts --no-audit --no-fund
node proof.mjs scopes
```

The [same client](proof.mjs) starts one Knolo MCP 0.2.4 server per install over stdio. [The experiment](mcp-scope.mjs) sends the three teacher questions to each server twice with the same per-image limit of two. It compares the text and structured responses and uses CLI 6.2.11 to export, verify and cite all 18 fresh receipts. It removes the temporary evidence after printing the measurements.

| Tools dependency | Rule across both packs | Rule on worksheet alone | Checks passed, both → worksheet |
| --- | ---: | ---: | ---: |
| 0.2.2 | #3 | #1 | 1/3 → 3/3 |
| 0.2.5 | #4 | #2 | 1/3 → 3/3 |

The two lockfiles select the same MCP, Core, protocol and Zod versions. MCP 0.2.4 allows either Tools version. The same pass counts can hide a change in position. The browser compares scopes only for 0.2.5. This command measures both.

## Replay the browser evidence

The browser uses the published Knolo Tools services. Use the two installations above. The page shows a second digest only after a completed scope comparison. A paused run can still be [rechecked as a single pack](LAB.md#recheck-the-download-independently). Extract the ZIP into a **new** `check/` folder under the project root. From the root run the following, substituting the 64 hex digits for **scope/report.json**.

```sh
node verify-scope.mjs check SCOPE_SHA256
```

To run the six additional searches through the **published MCP server**, substitute the same digest below. The second command also checks the entire original run. It starts an isolated local process with the two pinned images and no user config. Both commands use Tools 0.2.5 for the scope comparison.

```sh
node proof.mjs scopes check SCOPE_SHA256
```

For the unedited teacher task, expect 18 saved single-pack receipts, 9 additional receipts from 6 more searches, then `visible 1/3` and `only 3/3`. The Windows task has 12 + 9 receipts. Each single-pack test runs both versions. The scope test runs Tools 0.2.5 twice per question. The two public images and the policy are pinned in [scope-logic.mjs](scope-logic.mjs). The selected image is in the ZIP, the companion is in this repository.

Exit **0** means the observations reproduced, including any shortfalls. Exit **2** means verification stopped. The scope report binds the original run by SHA-256. An independent approval is still needed. A digest copied only from an untrusted download cannot identify the approved result.

## Keep both packs in the response

[Change the requested order](ORDER.md#check-your-own-two-packs) without rebuilding a host. With the teacher plan, putting the worksheet first brings the rule back to second place but still returns two Windows hits for the control. Requesting only the worksheet is the only one of these trials that meets all three requirements.

## Repeat the plan on an adapter

To test your own configuration, this separate step calls local **MCP**, **AI SDK**, **Mastra** or **OpenAI Agents**. It also works for a [single-pack lab run](LAB.md) that passes every new requirement. The adapter receives each approved question, including newly passing text and explicit no-hit controls. It gets no permission to increase the limits or retry.

Use the exact [search-preflight source](https://github.com/AALWindfall/knolo-core/tree/ed3be96aaca0aedbbecbee911957e6e97453dcf0/examples/search-preflight) from [PR #4170](https://github.com/HiveForensics-AI/knolo-core/pull/4170). This is an optional example on a proposed branch. Review the code and dependencies before running them. Extract its [pinned source ZIP](https://codeload.github.com/AALWindfall/knolo-core/zip/ed3be96aaca0aedbbecbee911957e6e97453dcf0) alongside this project and name its extracted root `core`. From the Turn the Sheet root, after the two installs above, build the sibling checkout once.

```sh
npm ci --prefix ../core --ignore-scripts --no-audit --no-fund
npm run build --prefix ../core
node receive-check.mjs ../core mcp
```

The six tests create their own examples and exercise the CLI. To check an actual download, use the **run/report.json** digest recorded when you approved the single-pack plan. Keep the scope digest for `verify-scope.mjs`. Start with the unedited teacher ZIP.

```sh
node lab-config.mjs both 2 1200 both.json
node receive.mjs check RUN_SHA256 ../core mcp both.json both-result --visible skills slate
node receive.mjs check RUN_SHA256 ../core mcp both.json selected-result --only slate
```

Run the two checks separately. The first intentionally exits **1**. Both packs stay mounted on the second call. Its exit is **0**.

```text
Case 1 · text · too-late at #4 (#2 in source) (0 B missing) · hits by source [2, 2]
Case 2 · text · pass · hits by source [0, 1]
Case 3 · no-hit control · unexpected hit · hits by source [2, 0]
HOLD 1/3
```

Each count follows the requested source order. For the Windows task, start in a fresh directory or use new config and result names. Use `both 2 640`, then `--visible skills slate` and `--only skills`. The expected counts for question 3 are `[0, 1]` and `[0]`. Replace `mcp` with `ai-sdk`, `mastra` or `openai-agents` for the other adapters. MCP links a real client and server in memory. The others invoke the local tool. All four use Knolo Tools. No API key or model is involved.

## Use a trusted configuration

```text
node receive.mjs CHECK RUN_SHA256 CORE HOST CONFIG NEW_DIR [--visible ID ... | --only ID ...]
```

1. Start with a lab ZIP, your separately approved run digest and your trusted V5 image and policy. For private inputs, add your originals to `CHECK` as `image.v5` and `policy.json`. A browser test alone cannot attest to another installation.
2. Supply your own static [host configuration](https://github.com/AALWindfall/knolo-core/blob/ed3be96aaca0aedbbecbee911957e6e97453dcf0/examples/search-preflight/README.md#gate-a-real-configuration) outside the download. The target ID, image pins, principal and policy bytes must match. The host may impose its own hit and byte ceilings. The two checked example modules are pinned by file hash. Keep the rest of the build and dependencies under your control.
3. With a single mount, omit both flags. With several, `--visible` checks the expected visible order before a request without `imageIds`. `--only` sends the listed IDs explicitly. Include the target. Only its hits can satisfy text requirements. Any hit fails a no-hit control.
4. [The receiver](receive.mjs) reconstructs the plan and reruns all original searches. An incomplete plan stops before the first host call. A complete plan gets one fresh call per question. A failed result still allows later questions to run. Check the process exit **and** the final report. Use an unused output directory for every run.

| Exit | Meaning |
| ---: | --- |
| 0 | Every approved requirement passed at the host. |
| 1 | Hold. The input plan failed or a host result missed a requirement. A plan held before host calls produces no host report. |
| 2 | Check incomplete. Discard any partial output and investigate. |

`NEW_DIR/report.json` is written last. It binds the approved run, local config, each original after-upgrade receipt and each fresh source receipt by digest. Keep the printed host report SHA-256 independently. IDs and timestamps can change on replay. **Keep the ZIP, local config and output private.** Even zero-hit receipts retain the query. Caller redaction preserves policy, principal and other evidence. An integrity check cannot establish factual accuracy or the usefulness of a passage to a human.
