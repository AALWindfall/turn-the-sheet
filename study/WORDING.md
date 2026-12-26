# The same wrong card in two clients

A teacher asks about the helper starting a cell late and also misreading a dot. For `Braille direction check one cell offset and one dot error` both Tools versions put **Equal totals** first. Both clients got the same verified result. The rule for handling those two errors together is in **Counting drift**, at position 6 in a wider search.

## Check three saved searches

These are separate, caller-redacted exports from the Codex client run. The root installation in the [README](../README.md) is enough. Run the commands individually.

```sh
node proof.mjs baseline files.v5 study/phrase-0.2.2.json study/phrase-0.2.5.json
node proof.mjs coverage files.v5 receipt-drift.json study/phrase-0.2.5.json
node proof.mjs coverage files.v5 receipt-drift.json study/retry-0.2.5.json
```

Expect `same-read` (exit 0), `missing-object` (exit 1), then `covered` (exit 0). The [first](phrase-0.2.2.json) and [second](phrase-0.2.5.json) receipts both cover the same 1,355 bytes. Neither contains the required card. The [retry](retry-0.2.5.json) covers all 1,301 bytes of **Counting drift**. The receipts establish the reads. The client and tool version come from the experiment setup.

## Reproduce the comparison

Install both lockfiles from the project root. Node.js 22.13+ and npm are sufficient. The default [runner](wording.mjs) talks directly to Knolo MCP 0.2.4 over stdio. The same V5, mount, policy and caller are used with Tools 0.2.2 and 0.2.5.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm ci --prefix study --ignore-scripts --no-audit --no-fund
node proof.mjs wording
```

The [12 synthetic requests](requests.json) were assigned nine required cards and three out-of-scope tasks before testing. Two fresh Codex contexts each received the same numbered scenarios, a common prefix and one of the two style instructions. Neither had the guide, target labels, tools or the other's replies. We kept all 12 phrases and all 12 questions as written. To reconstruct a prompt, join `prefix`, the chosen style, `instruction`, a blank line and the scenarios numbered `1. ` through `12. ` on separate lines.

The host already knows which rule a task requires. We test whether the search **delivers the entire required object**. This does not measure intent classification, answer accuracy or how people phrase requests. A different card might still be relevant. The independent [coverage check](COVERAGE.md) uses a reviewed guide receipt for each task.

## What the host received

The 18 supported requests comprise two wordings of each of nine tasks. Entries and bytes count search excerpts, including any rejected first hit. They exclude tool envelopes, `knolo_get` responses and the cost of extra round trips.

| Strategy | Search calls | Required card delivered | Entries · 0.2.2 / 0.2.5 | UTF-8 bytes · 0.2.2 / 0.2.5 |
| --- | ---: | ---: | ---: | ---: |
| First hit only | 18 | 12/18 | 18 / 18 | 23,357 / 23,238 |
| Ask for up to nine | 18 | 18/18 | 152 / 153 | 196,112 / 197,458 |
| Retry a miss once with the reviewed phrase | 24 | 18/18 | 24 / 24 | 31,183 / 31,064 |
| Use the reviewed phrase immediately | 18 | 18/18 | 18 / 18 | 23,254 / 23,254 |

* Both wordings of requests **2, 3 and 9** missed on the first try. Four of these six misses returned the same object and range across versions. Three were `same-read` and one had a plan warning. The other two changed cards but still missed. See `stableMisses` and `runs[].rows`. In the opening example look for `id: 9`, `style: "phrase"`, `first.cards: ["offset"]` and `wide.rank: 6`.
* All six out-of-scope searches returned a result, even the request for a replacement part number. The host has no approved role for these tasks. It made no follow-up read and assigned no coverage score. They appear separately in `summary.unsupported`.
* If the host controls the initial query, the reviewed phrase was the simplest choice here. Turn the Sheet uses that policy for ordinary handoffs. If a caller has already searched, verify coverage before using the answer or making the [one permitted retry](RETRIEVAL.md).

## Optional second client

We also ran the same workload through the [Codex app-server](codex-session.mjs) on Windows x64 with Node 24.22.1 and Codex CLI 0.180.0-alpha.5.1. This is an experimental local client check. Use only a trusted, compatible executable in an isolated environment. Replace the last argument with its absolute path.

```sh
node proof.mjs wording codex /absolute/path/to/codex
```

The test starts `app-server --stdio` with a temporary home, a single local MCP configuration and a read-only ephemeral thread. It checks the four Knolo tools with `mcpServerStatus/list` and invokes `mcpServer/tool/call`. This step sends no model turn. Both clients compare the text and structured responses. Apart from the `client` field, the reports agreed on every row. Receipt IDs, timestamps and bundle digests vary and stay out of the report.

Per version and client the runner performs 66 searches and 54 full reads. It exports every query with CLI 6.2.11, verifies and cites the redacted bundle in process, checks excerpt bytes against the image and compares the follow-up reads to the delivered cards. Failure to verify stops the run. The wider and direct searches are separate controls. The retry decision depends only on the first return and the required card.
