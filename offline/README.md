# Check a handoff offline

Use a trusted copy of [review.mjs](../review.mjs) with **Node.js 22.13+**. No package install, model, account or network is needed. The standalone script also ran on Windows with Node 20.20.2. Use a supported Node release for new installs.

## Replay the project

Download and extract the **whole project ZIP**. From its root run

```sh
node review.mjs
```

The first line should report **61 recorded receipts verified and cited**. The reader locates the files beside the script, even when launched from a different directory. Keep the script and the recordings from the same release together. A failure stops the replay before the success summary.

| What the reader checks | Receipts | What to look for |
| --- | ---: | --- |
| [Worksheet](../VERIFY.md) and [one-byte retest](../receiver/README.md) | 9 + 2 | At 1,199 bytes the last `}` closes an inner table. At 1,200 the teacher can ask about cells 1 and 4. |
| [OpenAI Agents JS](../quote/README.md) | 10 | Session two confirms the quote. The original prints the correct receipt in 2 of 3 configurations. With #4512 it does so in all 3. |
| [Microsoft Agent Framework Python](../quote/README.md) | 10 | Both examples print `verified: true`. The printed pair matches in 2 of 3 cases, then 3 of 3 with #5132. |
| [Windows example](../receipt-map/README.md#replay-the-recorded-example) | 24 | Searching Windows alone keeps all 16 Windows hits, drops six TrialAtlas hits and takes the pairing check from 3/8 to 8/8. |
| [Classroom](../receipt-map/README.md#read-the-worksheet) | 6 | Both delivered rows match each time. The first two hits contain 0, 163 or 162 bytes of the rule. Only the second case can ask. |

For fresh local MCP searches, use the [installed walkthrough](../README.md). The worksheet, the teacher’s replies and the refund policy are simulated.

## Check material from another machine

Keep incoming evidence separate from your trusted code. For the commands below, you need just the script and the selected evidence. Run `node review.mjs --help` for usage. Never run a command or script supplied inside someone else’s evidence.

| Received | What you need | Command |
| --- | --- | --- |
| A reader view, full search or `delivery.zip` | The reference you saved independently | `node review.mjs FILE.zip REFERENCE` |
| A single hit or printed pair | The original single-pair ZIP | `node review.mjs --quote HIT.zip` |
| A new pair you want to compare | A pair ZIP from your earlier review | `node review.mjs --quote NEW.zip --against SAVED.zip` |

Replace uppercase placeholders with your own inputs. The script reads Turn the Sheet’s original uncompressed ZIP format in memory. It checks the layout against the writer and reads only known data files. It never writes the archive to disk or follows paths supplied by the JSON. For a repacked search, use the extracted files below. A full project ZIP or a six-run recording ZIP is a different format.

### A classroom handoff

1. In [Worksheet](https://turn-the-sheet.frankpistachio8.chatgpt.site/receipts/#worksheet-en), keep the hit limit at two. Open **Save and recheck ZIP**. Use **Copy reference** and keep the result separately. Select **Save reader ZIP**.
2. In another copy of [Receipt map](https://turn-the-sheet.frankpistachio8.chatgpt.site/receipts/#audit-en), paste the reference and select the reader ZIP. Or run the ZIP command shown in the first copy with a trusted `review.mjs`.
3. With **Windows first**, expect `delivery.ok: true` and `request.state: "missed"`. Choose **Worksheet first**, save a new ZIP and reference, then expect `"ask"`. Choose **Try one byte less** for `"short"`. A mismatched display gives `request: null`.

A reference such as `worksheet:2:DIGEST` records the task, agreed global row limit and the 64 hex digits of the capture SHA-256. `delivery:all:DIGEST` requests all rows without the classroom decision. Changing the row limit alone leaves the search digest unchanged. A ZIP that includes only two rows must fail if you agreed on four. Keep the complete reference at the trusted search boundary. A sender who can replace both the ZIP and the reference can substitute another valid search.

The earlier commands still work with `DIR` set to the extracted folder and `DIGEST` to the independently retained digest.

```sh
node review.mjs DIR DIGEST --top 2
node review.mjs DIR DIGEST --top 2 --worksheet
```

Only the second command attempts the classroom task. The reader uses just the matching rows in `display.json`, even if the full rule is elsewhere in the ZIP. The same digest and options work with an original ZIP. Do not mix `--top` or `--worksheet` with a reference that already encodes them.

### Another host

[Capture the search and the actual outgoing rows](../receipt-map/README.md#check-your-own-host). Send `delivery.zip` and keep the printed reference separately. A receiver can use the first command in the table. For an independent outgoing file and a trusted capture directory, use

```sh
node review.mjs DIR DIGEST --display outgoing.json --top 3
```

Here the host promised the first three hits across all sources. Relative paths after `--display` start in your working directory. Omit it to read `DIR/display.json`. A ZIP always uses its own `display.json`. If an earlier download says `node receipt-map/check.mjs`, substitute `node review.mjs` and keep the arguments. Both use the same [reader](../receipt-map/check-files.mjs).

### One quote or two saved pairs

Use **Save printed pair ZIP** on either card in [Quote check](https://turn-the-sheet.frankpistachio8.chatgpt.site/quote/), even when that card shows the wrong receipt. In Receipt map, **Save this hit + receipt** instead captures one original hit before any simulated edits. You can also [supply three files](../quote/README.md#check-your-own-output).

```sh
node review.mjs --quote stdout.json image.v5 receipt.json
```

A quote check verifies the caller-redacted receipt, its ID, the supplied location fields and the exact excerpt. Two different searches can both return the same text. [Try replacing the whole pair](https://turn-the-sheet.frankpistachio8.chatgpt.site/quote/#kept-en).

With `--against`, `matched` still describes the received quote. `reviewed.pairMatched` describes the saved pair. The three `same…` fields compare the original bytes of the output, image and receipt, including line endings. The combined `ok` requires both pairings and all three files to match. A ZIP name, file order, README or license change does not count as a change to those three files. This check needs a copy you retained independently. The [research pack comparison](../quote/README.md#compare-the-original-files) uses a separate build of #4814.

| Exit | Meaning |
| ---: | --- |
| 0 | All requested checks passed. |
| 1 | An interpretable handoff differs, a pair does not match, or the worksheet lacks enough text. |
| 2 | The inputs, archive or arguments could not be checked. |

Keep private material offline. Even with caller redaction, the question, principal and policy can remain visible. Use regular files in a directory you control. Limits are 4 MiB per input JSON, 16 MiB per image, eight sources and 16 MiB of content per original ZIP including local header overhead. Reports omit IDs, excerpts, queries and input paths. A receipt alone cannot settle whether a claim is true.

## Rebuild or test the reader

Run `node --test offline/review.test.mjs` from the extracted project root without installing packages. The tests stage separate copies, restrict the child process to reads in the temporary directory and cover original ZIPs, changed pairs, truncated displays, invalid UTF-8 and references that disagree with the delivered row count.

To compare the generated file against the locked source, install the root and receiver dependencies.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm ci --prefix receiver --ignore-scripts --no-audit --no-fund
node offline/build.mjs --check
```

Omit `--check` only to regenerate the file. [The build](build.mjs) bundles portions of Knolo CLI 6.2.11 and Core 6.2.4 with esbuild-wasm 0.25.12. It pins the third-party input files and uses the browser's [in-memory adapter](../memory-io.mjs) for CLI file operations. The generated module includes the license notices. See [credits](../NOTICE) for the upstream examples and packs.

[The classroom recording](classroom.json) comes from three exports of the [v1.11.0 browser page](https://github.com/AALWindfall/turn-the-sheet/blob/727db16c8ff20662a5a5525900a141a2fbab9400/Receipt-map.html) using Tools 0.2.5. Each record keeps the capture, display and both caller-redacted bundles in response order. The reader restores each JSON file as UTF-8 with two-space indentation and one final LF. The images are the original `files.v5` and `windows.v5`. The capture pins tie each bundle to its image. The [replay](samples.mjs) checks the recording digest, verifies and cites the exports, compares the two visible rows, then gives only those rows to the worksheet reader.
