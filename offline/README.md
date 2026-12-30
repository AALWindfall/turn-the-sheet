# Check a handoff offline

Use **Node.js 22.13+**. The checks below require no npm install, network, API key or model. Use code you obtained from a trusted source. Keep evidence from someone else in a separate directory. Extract only the named data files you need.

## Replay the project

Download and extract the **whole project ZIP**. From its root run

```sh
node review.mjs
```

This reads the examples beside the script, even if you run it from another directory. Keep the script and the recordings from the same version together. The first line should report **51 recorded receipts verified and cited**. If a recording fails, the command stops without printing a success summary.

| What the reader checks | Receipts | What to look for |
| --- | ---: | --- |
| [Worksheet](../VERIFY.md) and [one-byte retest](../receiver/README.md) | 9 + 2 | At 1,199 bytes the last `}` closes only an inner table. At 1,200 the teacher can ask about cells 1 and 4. |
| [Two OpenAI Agents JS sessions](../quote/README.md) | 10 | All exports verify. The printed ID matches the quote in 2 of 3 configurations, then 3 of 3 with the proposed fix. |
| [Windows example](../receipt-map/README.md#replay-the-recorded-example) | 24 | Searching Windows alone keeps all 16 Windows hits, drops six TrialAtlas hits and takes the pairing check from 3/8 to 8/8. |
| [Classroom](../receipt-map/README.md#read-the-worksheet) | 6 | Both delivered rows match each time. The first two hits contain 0, 163 or 162 bytes of the rule. Only the second case can ask. |

For fresh local MCP searches, use the [installed walkthrough](../README.md). The worksheet and the teacher's replies are simulated.

## Check material from another machine

For these commands, you need only a trusted copy of [review.mjs](../review.mjs) and the input files. Run `node review.mjs --help` for usage. The script does not open ZIPs or follow paths inside the JSON.

**A classroom export.** In [Worksheet](https://turn-the-sheet.frankpistachio8.chatgpt.site/receipts/#worksheet-en), keep the hit limit at two and choose **Save and replay**. Save the command shown there separately. It contains the full capture digest and row limit. Extract the ZIP into a folder named after it, without the `.zip` extension. Put your trusted `review.mjs` beside the folder and run the saved command from there.

To run both checks manually, replace `DIR` with the extracted folder and `DIGEST` with the digest you kept.

```sh
node review.mjs DIR DIGEST --top 2
node review.mjs DIR DIGEST --top 2 --worksheet
```

The first command compares the delivered rows with the saved search. The second also uses the delivered rows for the worksheet task. With Windows first you should see `delivery.ok: true` and `request.state: "missed"`. Switch to **Worksheet first**, save a new ZIP and digest, and expect `"ask"`. Try one byte less for `"short"`. A mismatched display yields `request: null`.

**Another host.** Keep the original search at a trusted boundary. Save the outgoing rows independently from the actual host. Follow the [capture instructions](../receipt-map/README.md#check-your-own-host). For a host promising the first three results across all sources, use

```sh
node review.mjs DIR DIGEST --display display.json --top 3
```

Relative paths after `--display` start in your working directory. Omit the option to read `DIR/display.json`. If a browser download says `node receipt-map/check.mjs`, substitute `node review.mjs` and keep the arguments. Both use the same [directory reader](../receipt-map/check-files.mjs). A digest supplied alongside untrusted data cannot establish origin.

**A single quote.** Expand a hit in Receipt map and choose **Save this hit + receipt**. Use the three extracted files, or [supply your own](../quote/README.md#check-your-own-output).

```sh
node review.mjs --quote stdout.json image.v5 receipt.json
```

This uses Core to verify one exported receipt, then checks the printed ID and the excerpt bytes. Two separate searches can return the same text. Swapping just the receipt fails. Replacing the entire pair with another matching pair can pass. To identify previously approved files, keep their digests separately. The [source comparison in #4814](https://github.com/HiveForensics-AI/knolo-core/pull/4814) needs its own CLI build.

| Exit | Meaning |
| ---: | --- |
| 0 | The requested check passed. |
| 1 | A verified source and the display disagree, or the worksheet lacks enough text. |
| 2 | The inputs or arguments could not be checked. |

Keep private material offline. A caller-redacted receipt can still contain a question, principal and policy. Supply regular files in a directory you control. Use at most 4 MiB per input JSON, 16 MiB per image and eight sources. The command writes its report to standard output. Receipt integrity alone cannot settle whether a claim is true.

## Rebuild or test the reader

Run `node --test offline/review.test.mjs` from the extracted project root without installing packages. The tests stage separate copies, restrict the child process to reads in the temporary directory and include wrong-receipt, truncated-display and invalid UTF-8 cases.

To compare the generated file against the locked source, install the root and receiver dependencies.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm ci --prefix receiver --ignore-scripts --no-audit --no-fund
node offline/build.mjs --check
```

Omit `--check` only to regenerate the file. [The build](build.mjs) bundles portions of Knolo CLI 6.2.11 and Core 6.2.4 with esbuild-wasm 0.25.12. It pins the third-party input files and uses the browser's [in-memory adapter](../memory-io.mjs) for CLI file operations. The generated module includes the license notices. See [credits](../NOTICE) for the upstream examples and packs.

[The classroom recording](classroom.json) comes from three exports of the [v1.11.0 browser page](https://github.com/AALWindfall/turn-the-sheet/blob/727db16c8ff20662a5a5525900a141a2fbab9400/Receipt-map.html) using Tools 0.2.5. Each record keeps the capture, display and both caller-redacted bundles in response order. The reader restores each JSON file as UTF-8 with two-space indentation and one final LF. The images are the original `files.v5` and `windows.v5`. The capture pins tie each bundle to its image. The [replay](samples.mjs) checks the recording digest, verifies and cites the exports, compares the two visible rows, then gives only those rows to the worksheet reader.
