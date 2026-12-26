# What if a search returns only 256 bytes?

A teacher's host needs the entire **Paired observation** card. A second host sets a smaller excerpt limit. The same search still finds the same object, but the second host gets only 256 of 1,346 bytes. Both searches verify. Can the host fetch the rest, and what can it cite?

## Optional Python client

Use Node.js 22.13+ on PATH and an activated Python 3.12 virtual environment. From the repository root, install the dependencies once. Installation needs the registries or populated local caches.

```sh
npm ci --ignore-scripts --no-audit --no-fund
python -m pip install "mcp==1.30.0"
python -I study/sdk_reader.py
```

The [client](sdk_reader.py) runs offline over stdio. It starts the published Knolo MCP server twice using a temporary mount and audit directory. It uses the official Python MCP SDK, reads the JSON text channel and checks it against structured output. It needs no model, account or global host configuration.

1. **Hand off three full searches.** With default settings the Python client finds and reads three complete guide cards. It checks the source text and exercises a stale state root refusal. The CLI exports three caller-redacted receipts. A separate Node process runs `proof.mjs audit` on those files. Look for `matchingCitations` equal to 3.
2. **Change only the excerpt limit.** The second server uses `maxExcerptBytes=256`. The client searches for `paired observation` again and exports the short receipt separately. CLI verification succeeds. The baseline check exits 1 with `review-return`. The search plan and ordered hits match. Only the returned byte range differs.
3. **Read the remaining bytes.** The client follows each exclusive byte end with `knolo_get`, bounded by the previous complete read. Five calls reach 512, 768, 1,024, 1,280 and 1,346 bytes. The reassembled card matches the earlier one byte for byte. Re-exporting the second search yields an identical receipt covering only the first 256 bytes. The later reads need their own evidence if another party must verify delivery.

An expected baseline refusal is a passing test. The script itself exits 0. To repeat with Tools 0.2.5 instead of 0.2.2, keep the root installation and run

```sh
npm ci --prefix study --ignore-scripts --no-audit --no-fund
python -I study/sdk_reader.py --study
```

On Windows x64 with Python 3.12.14 and MCP SDK 1.30.0, Node 22.14.0 and 24.22.1 each passed both runs. Each run had 16 successful calls with matching text and structured results. One timed run of each combination took 3.66–3.83 seconds after installation on this machine. These timings include process startup and are illustrative.
