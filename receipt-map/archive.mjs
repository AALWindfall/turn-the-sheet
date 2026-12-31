// SPDX-License-Identifier: Apache-2.0
import { archive } from '../lab-archive.mjs';

// The writer stops at 16 MiB before the final local header. Allow room for
// that header, up to 23 directory entries (names <= 14 bytes) and the footer.
export const archiveLimit = 16 * 1024 * 1024 + 2048;

// Recognize only our exact STORE format. The caller still checks the evidence
// against the independent digest or receipt and the selected reader limit.
export async function readArchive(bytes, kind = 'map') {
  try {
    if ((kind !== 'map' && kind !== 'hit') ||
        !(bytes instanceof Uint8Array) || bytes.byteLength > archiveLimit) throw Error();
    // Snapshot the selected byte range, including for a Buffer or a subarray.
    const zip = new Uint8Array(bytes);
    const view = new DataView(zip.buffer);
    const entries = [];
    let at = 0;
    while (at + 30 <= zip.length && view.getUint32(at, true) === 0x04034b50) {
      const size = view.getUint32(at + 18, true);
      const length = view.getUint16(at + 26, true);
      const start = at + 30 + length;
      const end = start + size;
      // No flags, compression or extra fields. Never allocate by declared size.
      if (entries.length >= 23 || length > 14 || end > zip.length ||
          view.getUint32(at + 6, true) !== 0 || view.getUint32(at + 22, true) !== size ||
          view.getUint16(at + 28, true) !== 0) throw Error();
      const name = String.fromCharCode(...zip.subarray(at + 30, start));
      entries.push({ name, data: zip.subarray(start, end) });
      at = end;
    }
    // Reuse the writer's name allowlist and duplicate checks. A byte match
    // also covers every CRC, offset, directory field and the exact end.
    const rebuilt = archive(entries, kind);
    if (rebuilt.size !== zip.length) throw Error();
    const expected = new Uint8Array(await rebuilt.arrayBuffer());
    for (let i = 0; i < zip.length; i++) if (zip[i] !== expected[i]) throw Error();
    return new Map(entries.map(({ name, data }) => [name, data]));
  } catch {
    throw new Error('Invalid Turn the Sheet ZIP.');
  }
}
