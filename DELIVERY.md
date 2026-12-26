# When a verified excerpt ends one byte early

A host checks a Braille exercise using three rules from a pinned Knolo guide. The first rule is a JSON object. A search can return the right card and stop just before the closing `}`. Its receipt verifies. The parser still needs one more byte.

Run this from the project root with Node.js 22.13+ and npm. Nothing in this example sends paper data to the reader.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node proof.mjs deliver
```

The [example](delivery-run.mjs) uses one real stdio MCP mount, limits each query to one hit and caps excerpts at 1,199 bytes to put that brace just out of reach. Each query has a requirement chosen **before** searching. Byte offsets start at zero and exclude the right endpoint.

| Required JSON from this guide | Required range | Bytes reused | Separate `knolo_get` |
| --- | --- | ---: | --- |
| [Paired observation](receipt-spots.json) | [1037, 1200) | 162 | [1199, 1200) · 1 byte |
| [Independent crosscheck](receipt-cross.json) | [996, 1218) | 203 | [1199, 1218) · 19 bytes |
| [Counting drift](receipt-drift.json) | [1030, 1179) | 0 | [1030, 1179) · 149 bytes |

The third search gave us **Equal totals**, a different object. There is nothing to reuse from that hit. No fallback phrase is needed. The host hands 534 bytes to the rule parser in three pieces, one per rule. Each search export is identical before and after the reads. Only the actual responses supply text. The local image is used to check it.

Follow `runs[0].paper.shifted`. When the simulated observer starts one cell late, both pairs vote for `scan`. The drift rule stops the comparison at cell 1, site 4. With the right alignment the host releases a comparison. With a complete reversal it still releases a *wrong* comparison. [Paper assumptions](VERIFY.md#two-people-one-strip)

## Use your own image

This is for a host with an existing search workflow that must keep delivering particular passages across a reader change. If the only task is to fetch known IDs and offsets, call `knolo_get` directly. For open-ended questions, a human or application must decide which evidence is appropriate.

Choose a **trusted** V5 and a caller-redacted, allowed text-query export from that image. Check the publisher, pin, principal and policy first. The local example recreates the mount described by your trusted inputs in an isolated directory. It uses a test agent. A receipt cannot grant access to another host.

```sh
node proof.mjs deliver files.v5 receipt-spots.json
node proof.mjs deliver files.v5 receipt-spots.json 1 255 257
```

Substitute paths to your own image and reviewed export. The first command requests every reviewed interval, in review order. The second requests just bytes [255, 257) of entry 1. Here the search supplies one byte and a separate read supplies the other. Entry numbers start at 1. Offsets are relative to the object. A span must be a nonempty part of a reviewed interval and form complete UTF-8.

With files, the single-reader exercise runs Tools 0.2.2 with the original query, one hit and 256 bytes per excerpt. It allows up to 64 additional reads to handle eight ordinary results. To compare Tools 0.2.2 and 0.2.5 with the **original query and limit** and a common 1,600-byte ceiling, use `both` and supply the two files. Without files, `both` runs the three-rule exercise at 1,199 bytes on each reader.

```sh
npm ci --prefix study --ignore-scripts --no-audit --no-fund
node proof.mjs deliver both files.v5 receipt-spots.json
node proof.mjs deliver both
node delivery-reader.test.mjs --study
```

Optional host check with the [Codex app-server](study/WORDING.md) and a trusted local executable, no model turn or account needed. Substitute the executable's absolute path in `node proof.mjs deliver both codex ABSOLUTE_PATH`. We tested the same decisions, ranges and byte counts as direct stdio. Live receipt hashes change from run to run.

The command prints a local measurement, omitting the actual passages, queries and paths. `complete` means the search alone supplied all required bytes. `recovered` means the **original search still has a gap** and the host read the missing bytes separately. Both exit 0. Failure exits 2 without partial stdout. The [coverage command](study/COVERAGE.md) tests search alone.

## Integrate in a Node host

Use [delivery.mjs](delivery.mjs), [coverage.mjs](coverage.mjs), [receipt-diff.mjs](receipt-diff.mjs) and the pinned `@knolo/core` 6.2.4. Hold an independently trusted reference for every job. Never let search output, an untrusted document or a model choose its own permissions, reference or offsets.

Save this example in the project root as `one-rule.mjs` and run `node one-rule.mjs`. Expect `paired-sites/1 162 1`. The earlier, reviewed export is included. The example creates the current one from the live search ID using the official CLI. Apply your own schema checks before a decision.

```js
// Run from the root of a trusted copy of this edition.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { KnoloOpenClawService } from '@knolo/tools';
import { deliverReviewed } from './delivery.mjs';

const auditDir = mkdtempSync(join(tmpdir(), 'one-rule-'));
try {
  const path = resolve('files.v5'), policyPath = resolve('policy.json');
  const { sha256, stateRoot } = JSON.parse(readFileSync('pin.json'));
  const caller = { agentId: 'reader' };
  const service = await KnoloOpenClawService.create({
    auditDir, grokHome: auditDir, maxExcerptBytes: 1199,
    mounts: [{ id: 'slate', path, policyPath, sha256, stateRoot,
      principal: 'box:reader', agents: ['reader'] }],
  });
  const result = await service.search({ query: 'paired observation', limit: 1 }, caller);
  const current = execFileSync(process.execPath, [
    'node_modules/@knolo/cli/bin/knolo.mjs', 'receipt', 'export',
    result.receipts[0].receiptId, '--audit-dir', auditDir, '--policy', policyPath, '--redact',
  ], { windowsHide: true, timeout: 30000 });
  const { passages, report } = await deliverReviewed({
    image: readFileSync(path), reviewed: readFileSync('receipt-spots.json'), current, result,
    get: (request) => service.get(request, caller),
    span: { entry: 1, start: 1037, end: 1200 },
    maxGets: 2, maxBytes: 2048,
  });
  const rule = JSON.parse(passages[0]);
  assert.equal(rule.id, 'paired-sites/1');
  console.log(rule.id, report.reusedBytes, report.fetchedBytes);
} finally {
  rmSync(auditDir, { recursive: true, force: true, maxRetries: 3 });
}
```

- Supply the three files as `Uint8Array` or `Buffer`. Use one ordinary text search on one mount, one hit per object at most. Both exports must verify on that image with the same pack metadata, mount, principal and policy. Query and order may differ. Check `report.search.queryChanged` or use [baseline](study/RETRIEVAL.md#use-it-in-a-host-or-ci) when identity matters.
- The adapter checks the live hits, their receipt and the actual bytes. It requests only missing ranges on the original objects, advances to each returned end, and compares every piece to the pinned image. The result is in reference order. `report.ranges` records the actual continuations. The report is local. Official **search receipts cover only their searches**.
- Library defaults are 32 additional reads and 262,144 delivered bytes. Maximums are 256 reads and 1 MiB. Use `maxGets: 0` to require search alone. If the reviewed pack has a publisher label, include its original `--pack-ref` when exporting. The image is limited to 32 MiB and each export to 1 MiB. Set request timeouts and cancellation in the client. Keep the session, exports, queries and audit directory private. Redaction removes the caller. The query remains visible.
- On failure hold the whole decision. The promise rejects with `ERR_KNOLO_DELIVERY`, including when permission is denied, progress stalls, a byte differs, the reference is empty or a budget runs out. Completed reads may still have audit records. [Reader tests](delivery-reader.test.mjs) cover real read denial, a split Chinese character and a continuation starting with U+FEFF. Tools 0.2.2 drops that character in this example and delivery stops. Tools 0.2.5 preserves it.

## Replay public queries

After installing both lockfiles, use Python 3.9+ and Node. Only `fetch` contacts GitHub. It reads pinned ZIP members, checks their SHA-256 values and caches only images and query exports under `sheet-evidence-public`. No third-party project is installed or executed. `check` works offline.

```sh
python -I delivery-study.py fetch
python -I delivery-study.py check
```

These four examples come from one [public snapshot](https://github.com/plasticmemories-0823/trialatlas/tree/8e7425b41bc2bf9ecb26b6ecaad36baff60e8d63). All original intervals are covered by Tools 0.2.2 at the original limit of five. Continue with the same query, on the same bytes, with Tools 0.2.5. Positions below follow the original entries in order.

| Case | New positions | If we ask for up to 1,000 results | Reads after the five-hit search |
| --- | --- | --- | --- |
| 35 | 3, 4, 5, missing, missing | Both reappear | 2 reads · 1,571 bytes |
| 39 | 5, 1, 2 | Already covered | Reorder only · 0 bytes |
| 43 | 1, 2, 3, 4, missing | Fifth reappears at 6 | 1 read · 734 bytes |
| 138 | 1, missing, missing, missing, missing | Still only one hit | 4 reads · 3,431 bytes |

Cases 39 and 43 give opposite answers to [two common upgrade checks](UPGRADE.md). In case 138 the query mode changed from `partial` to `all`. A more selective result may serve the new search well. We measure whether the host can still supply specific earlier passages. We make no inference about the publisher's intended answer.

Add `--case N` to both commands for one record, or `--all` for all 277 [indexed exports](delivery-index.json). The [experiment](delivery-study.mjs) runs the two locked Tools services directly, verifies and cites the original and newly exported bundles with CLI 6.2.11, and checks delivered bytes and order against Core slices. It uses a local caller with the recorded principal and policy. Every original interval is treated as required for this test. Actual users may require fewer, different or no passages.

| Reader and excerpt limit | Search alone | With reads | Extra calls | Extra text bytes |
| --- | ---: | ---: | ---: | ---: |
| 0.2.2 · original limit · 1,600 bytes | 264/264 | 264/264 | 0 | 0 |
| 0.2.5 · original limit · 1,600 bytes | 224/264 | 264/264 | 51 | 41,575 |
| 0.2.5 · one hit · 256 bytes | 14/264 | 264/264 | 2,014 | 426,760 |

**Wider search is a useful alternative.** For the 40 gaps in the middle row, separate searches with a limit of 1,000 covered 38, returned 389,116 text bytes and still missed five objects across two cases. Reading the missing ranges took 11 more calls and returned 41,575 text bytes. This comparison starts after the original search. Counts exclude protocol, verification and audit overhead. Consider a larger initial limit when calls are expensive.

This convenience sample comes from 26 pinned public projects with 320 verifiable query exports. We excluded 43 without caller redaction, leaving 21 projects and 24 images. The 13 empty references were rejected without reads in every condition. The other 264 specify 651 ranges totaling 491,516 bytes. Grouping by image, original query, limit and ordered ranges leaves 212 distinct nonempty cases. The middle row then goes from 183 to 212.

**All 40 gaps in the middle row came from one project** with 143 nonempty references. Among the other 20 projects both readers already covered all 121 at the larger allowance. Under the tight limit the same 121 went from 14 to 121 with 310 extra reads. These are replay results on selected public data. They do not estimate a failure rate or imply adoption by those projects.
