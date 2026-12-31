// SPDX-License-Identifier: Apache-2.0
// A worker handles one replay OR one private check. No file chosen by a
// reader can enter the demo, its downloadable archive or a diagnostic.
import { sha256Hex } from '../node_modules/@knolo/core/dist/utils/sha256.js';
import { archive } from '../lab-archive.mjs';
import { archiveLimit } from '../receipt-map/archive.mjs';
import { experiment, restore } from './cases.mjs';
import { printedPair } from './packet.mjs';
import { originals } from './originals.mjs';
import { checkQuote, checkQuoteArchive } from './inspect.mjs';

const decode = data => new TextDecoder('utf-8', { fatal: true }).decode(data);
const unpack = data => Uint8Array.from(atob(data), c => c.charCodeAt(0));

async function replay(input, host) {
  const restored = restore(Object.fromEntries(Object.entries(input).map(([k, v]) => [k, unpack(v)])), host);
  const { runs, swapped, receipts, proposal } = experiment(restored);
  const files = [...restored.files].map(([name, data]) => ({ name, data }));
  const zip = archive(files, 'quote');
  const sha = sha256Hex(new Uint8Array(await zip.arrayBuffer()));
  const rows = {};
  for (const [key, run] of Object.entries(runs)) {
    const { shown, printed, original, changed, stdout } = run;
    // Preserve exactly the printed pair, including the deliberately useful
    // counterexample. No edited control or user file enters these downloads.
    const label = (host === 'js' ? 'OpenAI Agents JS' : 'Microsoft Agent Framework Python') + ' / ' + key;
    const packet = printedPair(run.pair, label, restored.files.get('LICENSE'), restored.files.get('NOTICE'));
    rows[key] = { shown, source: printed.name, sha: printed.digest, original, changed, packet,
      stdout: decode(stdout), exportText: decode(printed.bundle) };
  }
  const { cases, crlf } = originals({ runs, proposal });
  return { rows, receipts, swapped, zip, sha, proposal, cases, crlf };
}

const MiB = 1024 * 1024;
async function read(file, limit) {
  if (!(file instanceof File) || !file.size || file.size > limit) throw Error();
  return new Uint8Array(await file.arrayBuffer());
}

self.addEventListener('message', async ({ data }) => {
  let stage = 'replay';
  const hint = (_, key) => { stage = key; };
  try {
    if (data.kind === 'archive') {
      stage = 'archive';
      const bytes = await read(data.inputs[0], archiveLimit);
      stage = 'reviewed';
      const saved = data.inputs[1] ? await read(data.inputs[1], archiveLimit) : undefined;
      self.postMessage({ value: await checkQuoteArchive(bytes, hint, saved) });
    } else if (data.kind === 'files') {
      stage = 'files';
      const [text, pack, receipt] = data.inputs;
      const stdout = await read(text, 4 * MiB);
      const image = await read(pack, 16 * MiB);
      const bundle = await read(receipt, 4 * MiB);
      const value = checkQuote({ stdout, image, bundle }, hint);
      self.postMessage({ value });
    } else if (data.kind === 'demo') {
      const js = await replay(data.inputs, 'js');
      const python = await replay({ ...data.inputs, recording: data.framework }, 'python');
      self.postMessage({ value: { js, python } });
    } else throw Error();
  } catch {
    self.postMessage({ failed: stage });
  } finally {
    self.close();
  }
}, { once: true });
