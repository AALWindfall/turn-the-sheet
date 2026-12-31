// SPDX-License-Identifier: Apache-2.0
// One click, one worker. Check the label and source against the edition
// manifest, then verify each receipt independently and keep going on failure.
import { verifyOne } from './verify.mjs';
import { hash } from '../memory-io.mjs';

self.onmessage = async ({ data: { rows, images } }) => {
  self.onmessage = null;
  if (rows.length !== expectedRows.length) {
    self.postMessage({ error: true });
    return;
  }
  for (const [n, row] of rows.entries()) {
    const correct = hash(JSON.stringify(row)) === expectedRows[n];
    const item = correct ? await verifyOne(row, images[row.source]) : { id: row.id, ok: false };
    self.postMessage({ item });
  }
  self.postMessage({ done: true });
};
