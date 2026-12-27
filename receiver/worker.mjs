// SPDX-License-Identifier: Apache-2.0
import { inspect, caps } from './inspect.mjs';

self.onmessage = async ({ data: { files, span, sample, citation } }) => {
  try {
    if (citation !== undefined &&
      (!(citation instanceof Blob) || !citation.size || citation.size > caps.citation)) {
      throw new Error('citation');
    }
    const pointer = citation && new Uint8Array(await citation.arrayBuffer());
    const bytes = await Promise.all(files.map(async (f, i) => {
      if (!(f instanceof Blob) || !f.size || f.size > (i ? caps.bundle : caps.image)) throw new Error('size');
      return new Uint8Array(await f.arrayBuffer());
    }));
    self.postMessage({ ok: true, value: await inspect(bytes, { sample, span, citation: pointer }) });
  } catch (e) {
    const errors = ['citation', 'size', 'scope', 'publisher', 'range', 'empty', 'format', 'pin'];
    self.postMessage({ ok: false, code: errors.includes(e.message) ? e.message : 'invalid' });
  }
};
