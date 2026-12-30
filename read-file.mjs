// SPDX-License-Identifier: Apache-2.0
// The reader takes a single bounded copy. Directories and file links are refused.
import assert from 'node:assert/strict';
import { lstatSync, readFileSync } from 'node:fs';
import { bounded } from './window-logic.mjs';

export function file(path, max) {
  const st = lstatSync(path);
  assert.ok(st.isFile() && bounded(st.size, max));
  const bytes = readFileSync(path);
  assert.equal(bytes.length, st.size);
  return bytes;
}
