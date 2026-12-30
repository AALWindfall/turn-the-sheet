// SPDX-License-Identifier: Apache-2.0
// One job per worker. Private files go only through the local audit, which
// returns counts and issue positions. They never enter the public demo.
import { searchMemory } from '../local-search.mjs';
import { hash } from '../memory-io.mjs';
import { mounts, search } from './search.mjs';
import { auditFiles } from './memory.mjs';
import { parse } from './files.mjs';

async function live({ data, query, companion, windowsFirst, scope, byteLimit }) {
  const sources = mounts(data, companion, windowsFirst, hash, byteLimit);
  const run = (limit, q, ids) => searchMemory(sources, '0.2.5', limit, q, ids);
  const result = await search(sources, query, run, hash, scope);
  return { ...result, companion, windowsFirst, query };
}

async function audit({ files, digest, top }) {
  const inputs = new Map(files.map(f => [f.name, f]));
  if (inputs.size !== files.length || files.reduce((n, f) => n + f.size, 0) > 32 * 1024 * 1024) throw Error();
  async function read(name, max = 4) {
    const file = inputs.get(name);
    if (!(file instanceof File) || !file.size || file.size > max * 1024 * 1024) throw Error();
    return new Uint8Array(await file.arrayBuffer());
  }
  const original = await read('capture.json');
  if (hash(original) !== digest) throw Error();
  const count = parse(original).pins.length;
  if (!Number.isSafeInteger(count) || count < 1 || count > 8) throw Error();
  const pairs = [];
  for (let i = 1; i <= count; i++) pairs.push({
    image: await read('pack-' + i + '.v5', 16), bundle: await read('receipt-' + i + '.json'),
  });
  return auditFiles({ original, digest, display: await read('display.json'), pairs, top });
}

self.addEventListener('message', async ({ data }) => {
  try {
    const result = data.kind === 'audit' ? await audit(data) : await live(data);
    self.postMessage({ result });
  } catch {
    self.postMessage({ failed: true });
  } finally {
    self.close();
  }
}, { once: true });
