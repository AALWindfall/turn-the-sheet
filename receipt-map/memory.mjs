// SPDX-License-Identifier: Apache-2.0
// One request at a time in a dedicated worker, using the lab's in-memory CLI.
import { mount, writeFile, bundlePath, imagePath, clear } from '../memory-io.mjs';
import { audit, verifyResponse } from './verify.mjs';

export async function stage(_i, image, bundle) {
  mount(image, new Uint8Array());
  await writeFile(bundlePath, bundle);
  return { dir: '/test', pack: imagePath, file: bundlePath };
}

export async function auditFiles({ original, digest, display, pairs, top, lesson = false }) {
  try {
    if (!(display instanceof Uint8Array)) throw new Error();
    const saved = new Uint8Array(display);
    return await audit(original, digest, top, {
      lesson,
      readPairs: () => pairs,
      readDisplay: () => saved,
      verify: (response, inputs, query) => verifyResponse(response, inputs, query, stage),
    });
  } catch {
    throw new Error('Could not verify search evidence.');
  } finally {
    clear();
  }
}
