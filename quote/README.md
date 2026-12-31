# Check the receipt for one quote

**[OpenAI Agents JS](https://turn-the-sheet.frankpistachio8.chatgpt.site/quote/#js-en)** · **[Microsoft Agent Framework Python](https://turn-the-sheet.frankpistachio8.chatgpt.site/quote/#python-en)** · [Check my files](https://turn-the-sheet.frankpistachio8.chatgpt.site/quote/#files-en) · [Offline HTML](../Quote-check.html) · [中文](https://turn-the-sheet.frankpistachio8.chatgpt.site/quote/#zh)

> Annual enterprise refunds are available within 30 days.

Knolo’s two tutorials find the same 55-byte sentence. With the Windows guide first, both original programs print a receipt for the guide, which returned **zero hits**. Switch to **Policy first** and the problem disappears. The two tutorials perform different checks.

| Knolo example | What succeeds even with Windows first | Proposed change |
| --- | --- | --- |
| [OpenAI Agents JS](https://github.com/HiveForensics-AI/knolo-core/blob/978831c6cb32f3da5c7cd81d7ba4c0d2cb44da7b/examples/openai_agents_js/smoke.ts#L124-L167) | A second MCP session reads the quote back and confirms the original text. | [#4512](https://github.com/HiveForensics-AI/knolo-core/pull/4512) follows the hit’s own receipt ID and checks the image, root, object and range. |
| [Microsoft Agent Framework Python](https://github.com/HiveForensics-AI/knolo-core/blob/978831c6cb32f3da5c7cd81d7ba4c0d2cb44da7b/examples/microsoft_agent_framework_python/smoke.py#L110-L148) | The example verifies the images and takes the first result. Its output says `verified: true`. | [#5132](https://github.com/HiveForensics-AI/knolo-core/pull/5132) follows the hit to its own audit record and asks `knolo_verify` for that image. |

Both are changes to existing examples. The fixture is synthetic. Neither example called a model.

[![Microsoft Agent Framework Python. Both receipts verify. Only the policy receipt records the quote.](../quote-check.png)](https://turn-the-sheet.frankpistachio8.chatgpt.site/quote/#python-en)

## Replay the six runs

Each host has **six runs**. To check all twelve without installing packages, extract the full project ZIP and run `node review.mjs` with Node.js 22.13+. [See the other recorded checks](../offline/README.md).

For a detailed replay with the installed CLI, run these commands in the project root.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run quotes
```

The replay restores 42 files per host, checks the original bytes and repeats CLI 6.2.11 `verify` and `cite` for all 20 distinct query receipts. All 20 verify. In each tutorial, the printed pair matches in **2/3** original runs and **3/3** with its proposal. These are configurations of one example per host.

| Sources, in order | Both originals | Each respective proposal |
| --- | --- | --- |
| Windows, policy | Windows · 0 hits | Policy · 55 bytes match |
| Policy, Windows | Policy · 55 bytes match | Policy · 55 bytes match |
| Policy alone | Policy · 55 bytes match | Policy · 55 bytes match |

**Try 14 days** keeps the length at 55 UTF-8 bytes. The first difference is at byte 47, counting from zero. **Save printed pair ZIP** always captures the original stdout and the image and receipt corresponding to its ID. Even the incorrect pairs are preserved. **Save evidence ZIP** gives you all six runs of the selected tutorial, including the other exports. Changing the displayed text leaves both downloads untouched.

## Check your own output

Use a trusted local copy for private material. The checker reports counts, positions and a reason. Keep raw files, configs and audit logs private. A caller-redacted receipt can still contain the query, principal and policy.

**Have the original MCP config?** Use the installed version for this mode. Save the host’s JSON when it is printed. Before the audit rotates, run

```sh
node quote/check.mjs stdout.json --config knolo-mcp.json
```

Use your own trusted local MCP config and audit directory. This command reads the record for the printed ID. It checks the record digest, agent, principal and exact mount pins. Another mount of the same bytes cannot replace it. The CLI exports in memory. No server starts, no rebuild runs and no files are written. Repeating a search gives it a new ID.

**Have a single-hit ZIP?** In [Receipt map](https://turn-the-sheet.frankpistachio8.chatgpt.site/receipts/), select **Worksheet**, expand a result and choose **Save this hit + receipt**. Open [One ZIP](https://turn-the-sheet.frankpistachio8.chatgpt.site/quote/#zip-en) in a trusted copy of Quote check and select the original `sheet-hit-*.zip` directly. Alternatively use the [standalone reader](../offline/README.md) with Node.js 22.13+. Replace `HIT.zip` with your file name. No install or extraction is needed.

```sh
node review.mjs --quote HIT.zip
```

The ZIP preserves the original hit even when a simulated display omits it. It includes your query. The reader accepts original six-file `sheet-hit` ZIPs from Receipt map, including 1.12.0, and `sheet-pair` ZIPs from the two tutorials. It checks the output, image and receipt in memory. The accompanying text files do not establish trust. For the six-run practice ZIP, extract the example files listed under **Practice with the evidence ZIP**.

**Have three files?** Select **Three files** in **Check my files** or run

```sh
node review.mjs --quote stdout.json image.v5 receipt.json
```

After the root install, `node quote/check.mjs HIT.zip` and `node quote/check.mjs stdout.json image.v5 receipt.json` perform the same checks. A matching quote alone cannot tell you whether the file is the one you approved.

1. Use one UTF-8 JSON object for `stdout.json`. Supply the original smoke output or **one hit** from `structuredContent.hits`. Preserve the printed `excerpt` and `receiptId`. For a native hit, use `writeFileSync('stdout.json', JSON.stringify(hit) + '\n', { flag: 'wx', mode: 0o600 })` from Node’s `node:fs`. An earlier search hit checks only that stage of the handoff.
2. Use the exact Knowledge Image for the printed receipt as `image.v5`. Check its pin against an independent source.
3. Use a caller-redacted export as `receipt.json`. To make one, replace `PRINTED_ID` in `knolo receipt export PRINTED_ID --config knolo-mcp.json --redact --out receipt.json`. Use `--out` on Windows. Legacy PowerShell redirection can produce UTF-16.

If caller redaction is missing, ask the sender to export the original printed ID again with `--redact`. Keep the original receipt private. Editing its JSON by hand can invalidate it.

| Exit | Meaning | Example |
| --- | --- | --- |
| 0 | One exact match | `matched: true`, `within: 1`, `bytes: 55` |
| 1 | Receipt verified, pairing failed | `empty-receipt`, `different-receipt`, `different-text` or `ambiguous` |
| 2 | Unable to check | Missing audit, unredacted export, wrong image, malformed JSON or unsupported ZIP |

### What a match covers

[The checker](inspect.mjs) uses Core 6.2.4 to verify the export against the image and requires one entire returned excerpt to match exactly. For repeated text, include the original `objectId`. It checks each supplied location field (`imageId`, `objectId`, `stateRoot`, `start`, `end`), plus `kind`, `match`, `planRoot` and `resultRoot` if present. Supply both offsets or neither. The example’s own `quoteCheck` or `verified` flags never decide the result.

`within` is the position **inside that receipt**. `location` is `complete` for all five location fields, `partial` for some and `absent` for none. A match cannot establish who ran the query, which results were omitted, what appeared on screen or whether the policy is true. To check the outgoing list and order, retain the [independent capture and digest](../receipt-map/README.md#check-your-own-host).

Use query receipts for allowed chunk searches. Limits are 1 MiB for the MCP config, 4 MiB for other JSON inputs and 16 MiB per image. Use unique keys and unsigned safe integers. Optional UTF-8 signatures are accepted on host output and MCP config only. The excerpt is never normalized. The local reader also accepts MCP 0.2.7’s optional `autoRebuild.timeoutMs` (1–600,000). It checks the value without executing the hook.

## Compare the original files

[Try replacing both files](https://turn-the-sheet.frankpistachio8.chatgpt.site/quote/#kept-en). Save **A** from the proposed example with Windows first. Save **B** from the original with the policy alone. Choose **Compare two ZIPs**. Select B as the received ZIP and A as the copy you kept. Both runs used the same image and returned the same 55 bytes. Only one pair is identical to A.

For the JavaScript demonstration, run

```sh
node review.mjs --quote sheet-pair-js-B.zip
node review.mjs --quote sheet-pair-js-B.zip --against sheet-pair-js-A.zip
```

The first command exits 0. The second exits 1 with `matched: true` and `ok: false`. See [the result fields](../offline/README.md#one-quote-or-two-saved-pairs). For the Python exercise use `python` in place of `js` in both file names. For your own originals use a trusted [offline copy](../Quote-check.html) and select **Two ZIPs**.

| Files received | Quote matches attached receipt | Output identical to A | Receipt identical to A |
| --- | --- | --- | --- |
| A as saved | Yes | Yes | Yes |
| A output and B receipt | No | Yes | No |
| B output and B receipt | Yes | No | No |
| Only A’s last line ending changed | Yes | No | Yes |

The table holds for both hosts. The standalone check also compares the image bytes, identical here. It ignores the outer ZIP name, order and accompanying notes. Both pairs must verify and match. Even a perfect copy of the original zero-hit mistake exits 1. Keep A independently. A matching pair cannot identify which files you approved.

### Reproduce the research pack check

A separate command-line comparison uses [Knolo proposal #4814](https://github.com/HiveForensics-AI/knolo-core/pull/4814) on the same two JSON files. The browser compares bytes directly. No proposed CLI code is bundled. Use a trusted local checkout of [126dffc](https://github.com/AALWindfall/knolo-core/tree/126dffcb79432b033d416e8fbc98e54772c33426). In that checkout install the locked dependencies and build Core.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build --workspace @knolo/core
```

From the installed Turn the Sheet root, point to that checkout. This runs the two recordings, four cases each, in fresh temporary directories.

```sh
node quote/originals.integration.mjs ../knolo-core
```

[The script](originals.integration.mjs) uses the released CLI 6.2.11 to package and verify A’s `stdout.json` and `support-policy.receipt.json`. With #4814 it compares both files by name and bytes. Only A reports `sourceFilesChecked: 2`. All three changes give `RESEARCH_SOURCE_MISMATCH`. Packaging B again produces a valid new pack with a different digest. Retain the expected pack digest separately. Without a checkout argument, the script only builds and verifies the two A packs with the released CLI.

| Retained A pack | SHA-256 from CLI 6.2.11 |
| --- | --- |
| JS | `a8e9526e52dc56fd62c4d8b95b95ba94713134e0e911e43ec99819702c126408` |
| Python | `1e7055ded30e7d69b593c288dac75454ab5b944e6110dc6ea6c4b997eeb4b51d` |

## Run the real hosts

Optional. Use **trusted local builds only**. These commands run code from the checkout you supply. Prepare [knolo-core at 978831c6](https://github.com/HiveForensics-AI/knolo-core/tree/978831c6cb32f3da5c7cd81d7ba4c0d2cb44da7b) from its root with Node 24.22.1.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm ci --prefix examples/openai_agents_js --ignore-scripts --no-audit --no-fund
```

The last line installs the separate OpenAI Agents JS dependencies. Back in the installed Turn the Sheet directory, point to that checkout. These commands use the same synthetic policy and Windows guide.

```sh
node quote/collect.mjs ../knolo-core ai-sdk --order windows-first
node quote/collect.mjs ../knolo-core openai_agents_js --order windows-first
```

On the pinned original, the first command exits 0 and the second exits **1** with `empty-receipt`. The second session still confirmed the unedited quote. Try `--order policy-first` or omit the option for the policy alone. Three controls (`mcp-stdio-client`, `ai-sdk`, `mastra`) all follow the hit in all three configurations.

To keep a matching set in a new directory, add `--out`. A mismatch creates no output directory. The collector removes its temporary audit data on success and handled errors. A forced interruption may leave a `sheet-quote-*` directory.

```sh
node quote/collect.mjs ../knolo-core mastra --out fresh
node quote/check.mjs fresh/stdout.json fresh/support.v5 fresh/receipt.json
```

Run `node quote/collect.integration.mjs ../knolo-core` for the three controls. To include the two-session comparison, prepare a second build of the same checkout with [the proposed smoke.ts](https://github.com/AALWindfall/knolo-core/blob/e6940b9f9d537750f5796b7d105ceaf576d14775/examples/openai_agents_js/smoke.ts) in `examples/openai_agents_js`. Pass the second checkout as the next argument.

### Run the Python example and keep the printed ZIP

Use the same trusted upstream build and a Python 3.12 virtual environment. Install the requirements from the root of that checkout using the interpreter you will supply. Substitute its full executable path for `PYTHON`.

```sh
PYTHON -m pip install -r examples/microsoft_agent_framework_python/requirements.txt
```

From the installed Turn the Sheet directory, run the commands separately. On the original checkout with Windows first both exit **1** and report `empty-receipt`. Keep the first ZIP. Try the second checkout with [the proposed smoke.py](https://github.com/AALWindfall/knolo-core/blob/49ccecb7306c5bb69be910ec23777e9928936fb7/examples/microsoft_agent_framework_python/smoke.py) and a different output file. Both checks should now exit 0.

```sh
node quote/collect.mjs ../knolo-core microsoft_agent_framework_python --python PYTHON --order windows-first --pair python-original.zip
node review.mjs --quote python-original.zip
```

`--pair NEW.zip` also works with `openai_agents_js` and the three controls. It preserves the synthetic program’s actual output, corresponding V5 and redacted receipt, even on a verified mismatch. Use **either** `--pair` **or** `--out`. The latter retains only matching sets. Neither overwrites an existing destination.

To repeat the matrix, use three trusted upstream builds. Keep the base as `../knolo-core`, the JS change as `../with-4512` and the Python change as `../with-5132`. Include the separate JS lockfile install in the first two. The following also checks all three controls, replays every ZIP and verifies that a second write to the same path is refused.

```sh
node quote/collect.integration.mjs ../knolo-core ../with-4512 --python PYTHON ../with-5132
```

### Can the host export the receipt in time?

```sh
node quote/retention.mjs ../knolo-core
```

Each row runs one search with the refund policy first. The policy returns a hit. The Windows guide returns none but writes its own receipt. With a deliberately small **one-record** audit limit, only the Windows record remains by the time search returns. With **two slots**, both export and the quote matches.

Optionally pass a second trusted build of [proposal #4208](https://github.com/AALWindfall/knolo-core/tree/bb5d2f353b7ee40eb366548bd73781aebd6d0865). Its ordinary search behaves the same. The opt-in `searchWithCitations` also returns copies. With one slot, both copies verify and cite even though only one record remains in the audit. An authorized host keeping copies must manage storage and expiry.

## Sources

The [JS recording](recording.json) uses OpenAI Agents JS 0.21.0 and Node 24.22.1. The [Python recording](framework.json) uses Agent Framework Core 1.26.0, Python 3.12 and Node 22.14.0. Each contains six runs against MCP 0.2.7 over stdio with CLI 6.2.14 exports. [Restoration](cases.mjs) preserves each original output, including Python’s CRLF and JS’s LF. The demo uses [Knolo’s synthetic refund fixture](https://github.com/HiveForensics-AI/knolo-core/blob/978831c6cb32f3da5c7cd81d7ba4c0d2cb44da7b/examples/google_adk_python/prepare-fixture.mjs) and the [Windows pack by hdf-cmd](https://github.com/HiveForensics-AI/knolo-core/pull/394). [Credits and licenses](../NOTICE) · [Replay checks](cases.mjs) · [Browser tests](browser.cjs)
