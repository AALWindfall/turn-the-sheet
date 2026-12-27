// SPDX-License-Identifier: Apache-2.0
import { reviewSelection } from './selection.mjs';
import { caps } from './inspect.mjs';

self.onmessage = async ({ data: { files, citation, show, expected, pick } }) => {
  const read = async (file, limit, code) => {
    if (!(file instanceof Blob) || !file.size || file.size > limit) throw new Error(code);
    return new Uint8Array(await file.arrayBuffer());
  };
  try {
    const pointer = citation && await read(citation, caps.citation, 'citation');
    const input = await Promise.all(files.map((file, i) => read(file, i ? caps.bundle : caps.image, 'size')));
    const value = await reviewSelection(input, { citation: pointer, show, expected, pick });
    self.postMessage({ ok: true, value });
  } catch (e) {
    const accepted = ['citation', 'size', 'scope', 'publisher', 'range', 'empty', 'format', 'long', 'encoding', 'changed'];
    self.postMessage({ ok: false, code: accepted.includes(e.message) ? e.message : 'invalid' });
  }
};
