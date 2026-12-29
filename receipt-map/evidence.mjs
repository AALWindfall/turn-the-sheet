// SPDX-License-Identifier: Apache-2.0
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyResponse } from './verify.mjs';

export async function verifyEvidence(response, pairs, query) {
  try {
    const dir = mkdtempSync(join(tmpdir(), 'sheet-map-'));
    try {
      return await verifyResponse(response, pairs, query, (i, image, bundle) => {
        const pack = i + '.v5', file = i + '.json';
        const fresh = { flag: 'wx', mode: 0o600 };
        writeFileSync(join(dir, pack), image, fresh);
        writeFileSync(join(dir, file), bundle, fresh);
        return { dir, pack, file };
      });
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  } catch {
    throw new Error('Could not verify search evidence.');
  }
}
