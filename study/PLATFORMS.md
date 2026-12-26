# Portability notes · 26 December 2026

The reference runs used the release image in [pin.json](../pin.json). The HTML was generated from the same repository. Its SHA-256 is `ef171ff219326a48b182e9a33d435084b7dd7d938f7d756ae24d3d6b3be2bb00`. No service or logged-in browser profile is needed for the checker.

## Tests performed

| Environment | Checks |
| --- | --- |
| Windows x64 · Node 24.22.1 | Clean offline npm install from a populated cache, 39 tests, pair grid, full replay, caller-redacted demo export, all four external trials using live guide queries |
| Windows x64 · Node 22.14.0 | Rebuild check, 39 tests, pair grid, full replay, host handoff, repeated CLI audit of the Node 24 receipt transfer, Unicode reference |
| Windows · Edge 138.0.3351.109 and Firefox 153.0 | Offline Playwright contexts, both languages, keyboard navigation, PEF, HTML asset downloads, reload after closing the first session, stale and edited files |
| Linux x64 guest · Node 22.14.0 | Standalone build check, 39 tests, pair grid, Knolo replay, both Windows browser handoffs and the reserved Dotify trial with fresh MCP searches |

The guest ran on the same PC using QEMU 11.2.0 with software CPU emulation, an Alpine 6.12.115-0-virt kernel and a minimal userspace from Ubuntu Base 24.04.5. It booted without network or host file shares. The test image carried the release code, official Linux Node binary, installed JavaScript dependencies, a public Dotify fixture stream and synthetic handoff files. This exercises a different OS and runtime. It does not test npm registry access from Linux or constitute an independent reader study.

## Repeat with two systems

Install the locked packages on both hosts as in [VERIFY](../VERIFY.md). With Playwright available to Node on the first machine, run the two browser checks. The optional browser driver is outside the runtime dependencies. Use a Playwright-managed Chromium or set `CHROMIUM_PATH` to the full path of a compatible browser. For a Playwright Firefox installation, set `SHEET_BROWSER` to `firefox`. Our driver version was 1.62.1.

```sh
node browser-check.cjs
node handoff-check.cjs sheet-session-test
```

The second command writes the **synthetic** private question, reply and expected report in a fresh directory. It uses an independent browser context for the reader. Only for this test, transfer the synthetic JSON files to the second machine. Run

```sh
node proof.mjs accept sheet-session-test/private.json sheet-session-test/reply.json --report sheet-session-test/replayed.json --receipts sheet-evidence-test
node proof.mjs audit sheet-evidence-test
node -e "require('node:assert/strict').deepEqual(require('./sheet-session-test/report.json'),require('./sheet-session-test/replayed.json'))"
```

Expected findings are `scan` and `scan`, followed by `conflict` with reason `guard` and `revisit` equal to `[{"cell":1,"site":4}]`. The comparison stays null. IDs change between independent runs.

`npm run browser` runs both browser checks without retaining the example files. The checks cover machine-readable labels, keyboard controls and selected viewport widths down to 320 CSS pixels. They do not measure spoken output, physical Braille legibility or accessibility for every reader.
