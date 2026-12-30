// SPDX-License-Identifier: Apache-2.0
// A worker handles one replay OR one private check. No file chosen by a
// reader can enter the demo, its downloadable archive or a diagnostic.
import { sha256Hex } from '../node_modules/@knolo/core/dist/utils/sha256.js';
import { archive } from '../lab-archive.mjs';
import { experiment, restore } from './cases.mjs';
import { checkQuote } from './inspect.mjs';

const decode = data => new TextDecoder('utf-8', { fatal: true }).decode(data);
const unpack = data => Uint8Array.from(atob(data), c => c.charCodeAt(0));

async function replay(input) {
  const restored = restore(Object.fromEntries(Object.entries(input).map(([k, v]) => [k, unpack(v)])));
  const { runs, swapped, receipts } = experiment(restored);
  const files = [...restored.files].map(([name, data]) => ({ name, data }));
  const zip = archive(files, 'quote');
  const sha = sha256Hex(new Uint8Array(await zip.arrayBuffer()));
  const rows = {};
  for (const [key, run] of Object.entries(runs)) {
    const { shown, printed, original, changed, stdout } = run;
    rows[key] = { shown, source: printed.name, sha: printed.digest, original, changed,
      stdout: decode(stdout), exportText: decode(printed.bundle) };
  }
  return { rows, receipts, swapped, zip, sha };
}

async function read(file, mb) {
  if (!(file instanceof File) || !file.size || file.size > mb * 1024 * 1024) throw Error();
  return new Uint8Array(await file.arrayBuffer());
}

self.addEventListener('message', async ({ data }) => {
  let stage = 'replay';
  try {
    if (data.kind === 'files') {
      stage = 'files';
      const [text, pack, receipt] = data.inputs;
      const stdout = await read(text, 4);
      const image = await read(pack, 16);
      const bundle = await read(receipt, 4);
      const value = checkQuote({ stdout, image, bundle }, (_, key) => {
        stage = key;
      });
      self.postMessage({ value });
    } else if (data.kind === 'demo') {
      self.postMessage({ value: await replay(data.inputs) });
    } else throw Error();
  } catch {
    self.postMessage({ failed: stage });
  } finally {
    self.close();
  }
}, { once: true });
