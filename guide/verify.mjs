// SPDX-License-Identifier: Apache-2.0
// These are the published receipt commands. Their filesystem is a temporary
// in-memory mount shared only by a single, sequential worker.
import { runReceiptCli } from '../node_modules/@knolo/cli/bin/receipt.mjs';
import * as core from '../offline/core.mjs';
import { bundlePath, imagePath, clear, hash, mount, writeFile } from '../memory-io.mjs';

export async function verifyOne(row, image) {
  const { id, raw, digest } = row;
  try {
    const bundle = new TextEncoder().encode(raw);
    const note = JSON.parse(raw).receipt;
    if (digest !== hash(bundle) || note.receiptId !== id || note.imageId !== row.source ||
      note.query !== row.query || note.hitCount !== row.hits || note.returned.length !== row.hits) {
      return { id, ok: false };
    }
    mount(image, new Uint8Array());
    await writeFile(bundlePath, bundle);
    const cli = action => runReceiptCli([action, bundlePath, '--pack', imagePath], {
      cwd: '/test', homeDir: '/test', core, print() {},
    });
    const verify = await cli('verify');
    const cite = await cli('cite');
    if (verify.ok === true && verify.redactedCaller && verify.receiptId === id &&
        verify.decision === 'allow' && verify.integrity === 'record-and-replay' &&
        verify.byteSha256 === hash(image) && verify.stateRoot === cite.pack.stateRoot &&
        verify.byteSha256 === cite.pack.byteSha256 && cite.bundleSha256 === 'sha256-' + digest) {
      return { id, ok: true, verify, cite };
    }
    return { id, ok: false };
  } catch {
    return { id, ok: false };
  } finally {
    clear();
  }
}
