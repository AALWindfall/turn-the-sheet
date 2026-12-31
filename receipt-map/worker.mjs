// SPDX-License-Identifier: Apache-2.0
// One job per worker. Private files go only through the local audit, which
// returns counts and issue positions. They never enter the public demo.
import { searchMemory } from '../local-search.mjs';
import { clear, hash } from '../memory-io.mjs';
import { mounts, search } from './search.mjs';
import { stage } from './memory.mjs';
import { archiveLimit } from './archive.mjs';
import { checkArchive, checkInputs } from './input.mjs';
import { verifyResponse } from './verify.mjs';

async function live({ data, query, companion, windowsFirst, scope, byteLimit }) {
  const sources = mounts(data, companion, windowsFirst, hash, byteLimit);
  const run = (limit, q, ids) => searchMemory(sources, '0.2.5', limit, q, ids);
  const result = await search(sources, query, run, hash, scope);
  return { ...result, companion, windowsFirst, query };
}

const verify = (response, pairs, query) => verifyResponse(response, pairs, query, stage);
async function inspect({ files, digest, top, lesson }, hint) {
  const options = { digest, top, lesson };
  hint('', 'selection');
  if (!files.length || files.length > 32 || files.some(f => !(f instanceof File))) throw Error();
  hint('', 'size');
  if (files.reduce((n, f) => n + f.size, 0) > 32 * 1024 * 1024) throw Error();
  if (files.length === 1) {
    if (files[0].size > archiveLimit) throw Error();
    return checkArchive(new Uint8Array(await files[0].arrayBuffer()), options, verify, hint);
  }
  hint('', 'mixed');
  if (files.some(f => /\.zip$/i.test(f.name) || /^(?:application\/(?:x-)?zip(?:-compressed)?)$/i.test(f.type))) throw Error();
  hint('', 'duplicate');
  const inputs = new Map(files.map(f => [f.name, f]));
  if (inputs.size !== files.length) throw Error();
  const read = async (name, max) => {
    const f = inputs.get(name);
    if (!f?.size || f.size > max) throw Error();
    return new Uint8Array(await f.arrayBuffer());
  };
  return checkInputs(read, options, verify, hint, inputs.keys());
}

self.addEventListener('message', async ({ data }) => {
  let issue;
  const hint = (_, code, source) => { issue = { code, source }; };
  try {
    const result = data.kind === 'audit' ? await inspect(data, hint) : await live(data);
    self.postMessage({ result });
  } catch {
    self.postMessage({ failed: true, issue });
  } finally {
    clear();
    self.close();
  }
}, { once: true });
