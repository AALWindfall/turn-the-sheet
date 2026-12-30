# Check the receipt for one quote

**[Try it](https://turn-the-sheet.frankpistachio8.chatgpt.site/quote/)** · [Check my files](https://turn-the-sheet.frankpistachio8.chatgpt.site/quote/#files-en) · [Offline HTML](../Quote-check.html) · [中文](https://turn-the-sheet.frankpistachio8.chatgpt.site/quote/#zh)

In Knolo’s OpenAI Agents JS example, one MCP session searches for `enterprise refunds`. A second session checks the quote against the source text. Both succeed. The example prints a receipt for a Windows guide with **zero hits**. This test uses a synthetic policy and makes no model call.

The [original example](https://github.com/HiveForensics-AI/knolo-core/blob/978831c6cb32f3da5c7cd81d7ba4c0d2cb44da7b/examples/openai_agents_js/smoke.ts#L124-L167) takes the first receipt. [Proposal #4512](https://github.com/HiveForensics-AI/knolo-core/pull/4512) follows the hit’s own ID and checks the image, root, object and range. Choose **Policy first** to see how an ordinary test can miss the problem.

## Replay the six runs

To include all six runs in the offline review, extract the full project ZIP and run `node review.mjs` with Node.js 22.13+. [See the other recorded checks](../offline/README.md).

To see the quote results alone, use the installed CLI. From the project root with Node.js 22.13+ and npm, run

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run quotes
```

After installation, the replay needs no network, model or account. It restores 42 files, checks their pinned bytes and repeats CLI 6.2.11 `verify` and `cite` for all ten distinct query receipts. All ten verify. The quote matches the **printed** receipt in two of three original runs and three of three with #4512.

| Sources, in order | Original | With #4512 |
| --- | --- | --- |
| Windows, policy | Windows · 0 hits | Policy · 55 bytes match |
| Policy, Windows | Policy · 55 bytes match | Policy · 55 bytes match |
| Policy alone | Policy · 55 bytes match | Policy · 55 bytes match |

**Try 14 days** keeps the length at 55 UTF-8 bytes. The first difference is at byte 47, counting from zero. The original files stay unchanged. In the next test, two searches have the same question, image and passage. Swapping their receipts still changes the ID.

## Check your own output

Use a trusted local copy for private material. The checker reports counts, positions and a reason. Keep raw files, configs and audit logs private. A caller-redacted receipt can still contain the query, principal and policy.

**Have the original MCP config?** Use the installed version for this mode. Save the host’s JSON when it is printed. Before the audit rotates, run

```sh
node quote/check.mjs stdout.json --config knolo-mcp.json
```

Use your own trusted local MCP config and audit directory. This command reads the record for the printed ID. It checks the record digest, agent, principal and exact mount pins. Another mount of the same bytes cannot replace it. The CLI exports in memory. No server starts, no rebuild runs and no files are written. Repeating a search gives it a new ID.

**Have an export?** Select the three files in **Check my files** or use a trusted copy of the [standalone reader](../offline/README.md) with Node.js 22.13+. No npm install is needed.

```sh
node review.mjs --quote stdout.json image.v5 receipt.json
```

After the root install, `node quote/check.mjs stdout.json image.v5 receipt.json` performs the same check. A matching quote alone cannot tell you whether the file is the one you approved.

1. Use one UTF-8 JSON object for `stdout.json`. Supply the original smoke output or **one hit** from `structuredContent.hits`. Preserve the printed `excerpt` and `receiptId`. For a native hit, use `writeFileSync('stdout.json', JSON.stringify(hit) + '\n', { flag: 'wx', mode: 0o600 })` from Node’s `node:fs`. An earlier search hit checks only that stage of the handoff.
2. Use the exact Knowledge Image for the printed receipt as `image.v5`. Check its pin against an independent source.
3. Use a caller-redacted export as `receipt.json`. To make one, replace `PRINTED_ID` in `knolo receipt export PRINTED_ID --config knolo-mcp.json --redact --out receipt.json`. Use `--out` on Windows. Legacy PowerShell redirection can produce UTF-16.

To practice with fresh data, open [Receipt map](https://turn-the-sheet.frankpistachio8.chatgpt.site/receipts/), select **Worksheet**, expand a result and choose **Save this hit + receipt**. Extract the ZIP for these three files. It saves the original hit and its own receipt even if the simulated display omits it. The ZIP includes your question.

| Exit | Meaning | Example |
| --- | --- | --- |
| 0 | One exact match | `matched: true`, `within: 1`, `bytes: 55` |
| 1 | Receipt verified, pairing failed | `empty-receipt`, `different-receipt`, `different-text` or `ambiguous` |
| 2 | Unable to check | Missing audit, wrong image, malformed JSON or unsupported input |

### What a match covers

[The checker](inspect.mjs) uses Core 6.2.4 to verify the export against the image and requires one entire returned excerpt to match exactly. For repeated text, include the original `objectId`. It checks each supplied location field (`imageId`, `objectId`, `stateRoot`, `start`, `end`), plus `kind`, `match`, `planRoot` and `resultRoot` if present. Supply both offsets or neither. The example’s own `quoteCheck` or `verified` flags never decide the result.

`within` is the position **inside that receipt**. `location` is `complete` for all five location fields, `partial` for some and `absent` for none. A match cannot establish who ran the query, which results were omitted, what appeared on screen or whether the policy is true. To check the outgoing list and order, retain the [independent capture and digest](../receipt-map/README.md#check-your-own-host).

Use query receipts for allowed chunk searches. Limits are 1 MiB for the MCP config, 4 MiB for other JSON inputs and 16 MiB per image. Use unique keys and unsigned safe integers. Optional UTF-8 signatures are accepted on host output and MCP config only. The excerpt is never normalized. The local reader also accepts MCP 0.2.7’s optional `autoRebuild.timeoutMs` (1–600,000). It checks the value without executing the hook.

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

### Can the host export the receipt in time?

```sh
node quote/retention.mjs ../knolo-core
```

Each row runs one search with the refund policy first. The policy returns a hit. The Windows guide returns none but writes its own receipt. With a deliberately small **one-record** audit limit, only the Windows record remains by the time search returns. With **two slots**, both export and the quote matches.

Optionally pass a second trusted build of [proposal #4208](https://github.com/AALWindfall/knolo-core/tree/bb5d2f353b7ee40eb366548bd73781aebd6d0865). Its ordinary search behaves the same. The opt-in `searchWithCitations` also returns copies. With one slot, both copies verify and cite even though only one record remains in the audit. An authorized host keeping copies must manage storage and expiry.

## Sources

[The recording](recording.json) comes from six runs of OpenAI Agents JS 0.21.0 on Node 24.22.1 against MCP 0.2.7 over stdio, with CLI 6.2.14 exports. The demo uses [Knolo’s synthetic refund fixture](https://github.com/HiveForensics-AI/knolo-core/blob/978831c6cb32f3da5c7cd81d7ba4c0d2cb44da7b/examples/google_adk_python/prepare-fixture.mjs) and the [Windows pack by hdf-cmd](https://github.com/HiveForensics-AI/knolo-core/pull/394). [Credits and licenses](../NOTICE) · [Replay checks](cases.mjs) · [Browser tests](browser.cjs)
