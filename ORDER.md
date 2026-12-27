# Can both packs stay in the answer?

[See Q22 online](https://turn-the-sheet.frankpistachio8.chatgpt.site/order/) · [Offline viewer](Mount-order.html) · [Your own two packs](#check-your-own-two-packs) · [Original questions and scoring](https://github.com/jajazpua/ChangeProof/tree/2dda2e478dc3444a85d601c6a4fe0eeecadcd7a0/pilots/knolo-294/search)

> The provider accepts its own response but the old reader fails.

A developer has a Windows CI guide and a playbook on compatibility. For this question the playbook author chose **Nullable result breaks an older reader**. A client shows just the first suggestion. The response contains the full **811 bytes**, but six Windows hits precede it.

| Same query and mounts, up to eight hits per pack | Hits returned | Playbook target |
| --- | ---: | ---: |
| `imageIds: ["skills", "files"]` | 6 + 8 | 7th |
| `imageIds: ["files", "skills"]` | 8 + 6 | 1st |
| `imageIds: ["files"]` | 8 | 1st |

The first two requests deliver the same hits within each source. Only the order in the request changes. The caller can put the relevant pack first **when it already knows which pack to prioritize**.

两份资料都保留。第 22 题的目标章节共 811 字节，一字不缺。把兼容性手册放在请求的首位，章节就从第 7 条回到第 1 条。如果要求整份回复零命中，交换顺序无效。下方命令也能在你自己的两份资料上实测。

## Repeat the measurements

Use Node.js 22.13+ and npm in the project root. Both installs use the published MCP 0.2.4 server and CLI 6.2.11. No second checkout or model is needed.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm ci --prefix study --ignore-scripts --no-audit --no-fund
node proof.mjs order
```

The [client](proof.mjs) starts local servers over stdio. [Each response](search-checked.mjs) must agree in text and structured form. For each requested image we export, verify and cite the fresh receipt and check the returned excerpt against the original bytes. All **250 searches and 400 receipts** are made again. Exit 0 for this public demonstration means the saved observations reproduced, including the misses.

- **50 original searches.** With Tools 0.2.2, request just the playbook. Check every result root, match mode and hit order against [the author’s raw results](changeproof-results.json). This reproduces 38/50.
- **200 order trials.** With Tools 0.2.5, try the three requests above plus one without `imageIds` for each question. The default has Windows first. The program checks that the explicit same-order request gives the same response, that the whole list follows the measured source order, and that each source retains its own result root and byte ranges. Timestamps and receipt IDs vary.

### What changed across all 50?

For 40 questions, count the expected playbook section only if it is first. For 10 off-topic questions, require zero hits in the entire response. These are the author's **raw first-choice** labels. We added the second mount. The author's optional reranker and production workloads are outside this test.

| Tools 0.2.5 | Target first / 40 | Empty / 10 | Combined / 50 | Target anywhere / 40 |
| --- | ---: | ---: | ---: | ---: |
| Playbook alone | 35 | 4 | 39 | 39 |
| Both, Windows first | 6 | 4 | 10 | 39 |
| Both, playbook first | 35 | 4 | 39 | 39 |

**29 previously correct first choices moved down.** Eleven cases already failed alone. Q10 never returned its target. Q03 received 16 hits, with its target at position 9. Q22 received 14, with its target at 7. No additional empty-control failures occurred on this set. Try the [teacher’s task](RECEIVE.md) for a case where the extra source also answers a question that must stay empty.

The [viewer](Mount-order.html) replays [these measurements](mount-study.json). Changing **Read** counts how many targets fall inside the chosen prefix of those responses. It sends no new search. The [separate limit experiment](WINDOW.md) actually repeats searches with different per-image limits. All figures describe these fixed questions.

## Check your own two packs

1. In the [search lab](LAB.md#ask-your-own-question), approve a plan for the target. Set **Latest rank** on passages where position matters. Save the ZIP and the separately displayed `run/report.json` SHA-256. Extract to a fresh `check/` directory. For custom inputs add your trusted original `image.v5` and `policy.json` there.
2. Choose another trusted V5 image that accepts the same policy and principal. Confirm its SHA-256 independently and use a distinct mount ID. Do not take the second path or either digest from an untrusted ZIP. Use only material you have permission to search.
3. Replace the two digest placeholders with 64 hex digits each. Run from the project root.

```sh
node proof.mjs order check RUN_SHA256 other.v5 OTHER_SHA256 companion
```

This simulates adding the companion **before** the approved target in a fresh local MCP configuration. The two images stay mounted. The program first reconstructs the plan and repeats the original single-pack searches. Only an accepted run with every new question passing enters the four order trials. Use up to six questions, three limits, eight hits per image and 8,192 bytes per hit. Use [the adapter check](RECEIVE.md#use-a-trusted-configuration) to test your actual host configuration.

| Exit for a custom plan | Meaning |
| --- | --- |
| 0 | The default, companion-first response met every requirement. |
| 1 | Hold the input plan or the companion-first response. A successful alternative does not change that decision. |
| 2 | Check incomplete. Inspect the inputs and discard any partial output. |

For a quick test with the public worksheet, save the unedited [teacher ZIP](https://turn-the-sheet.frankpistachio8.chatgpt.site/lab/#two-packs) and use its **run** digest. Use the scope digest only for the [separate recorded two-pack replay](RECEIVE.md#replay-the-browser-evidence).

```sh
node proof.mjs order check RUN_SHA256 windows.v5 1be1d3583d0fc9fbb7d34923d611a2a752edf2600672b55b3746b991a5edf501 skills
```

Expect **1/3** with Windows first, **2/3** with the worksheet first and **3/3** for the worksheet alone. Reordering restores the rule but leaves the unexpected Git results. This command intentionally exits 1.

### Save and inspect the evidence

Append `--receipts sheet-evidence-order` to either command. Choose an unused private directory. Each file named in `report.json` contains one caller-redacted receipt. **Questions, policy, principal and identifiers remain.** Keep the printed report digest separately. The report is written last. Only a completed run with a matching digest can identify the intended set of files.

To check one receipt from the public 50-question run, use the matching source. For Q22 with Windows first, the second export belongs to the playbook.

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify sheet-evidence-order/otherFirst-22-2.json --pack changeproof.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite sheet-evidence-order/otherFirst-22-2.json --pack changeproof.v5
node --test order.test.mjs
node build-order.mjs --check
```

[Tests](order.test.mjs) reopen all 400 saved receipts. They also use two custom images, a different principal and policy, a late passage, an unexpected control hit and a quiet companion. The viewer build checks its embedded script and measurement data against the source files.

## Data and license

- [ChangeProof, by jajazpua](https://github.com/jajazpua/ChangeProof/tree/2dda2e478dc3444a85d601c6a4fe0eeecadcd7a0/pilots/knolo-294), [Apache-2.0](https://github.com/jajazpua/ChangeProof/blob/2dda2e478dc3444a85d601c6a4fe0eeecadcd7a0/pilots/knolo-294/LICENSE). `changeproof.v5` and `changeproof-results.json` are unchanged copies of `evidence/files.v5` and `search/results.json`. The original queries, labels and English section names are credited in the viewer. No code from the pilot is executed. The order trials, translations, summaries and viewer are Turn the Sheet additions.
- [Windows Node CI example](https://github.com/HiveForensics-AI/knolo-core/tree/386962ea771253944ed2f33ac99b098270770d76/examples/windows-node-ci-pack/verification). See [NOTICE](NOTICE) and [LICENSE](LICENSE). The images use the same policy. [The runner](order.mjs) fixes the source hashes and uses the earlier reader study to cross-check all questions.
