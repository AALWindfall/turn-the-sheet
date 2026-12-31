// SPDX-License-Identifier: Apache-2.0
// Directory, browser selection and STORE archive all use the same names,
// per-file limits, independent reference and verifier. No document supplies
// a path, row budget or worksheet flag.
import { readArchive } from './archive.mjs';
import { audit } from './verify.mjs';

const MiB = 1024 * 1024;
export async function checkInputs(read, { digest, top, lesson }, verify, hint, selected = []) {
  async function take(name, max, kind, number) {
    hint('Check ' + name + ' (1 byte to ' + max + ' MiB).', kind, number);
    const bytes = await read(name, max * MiB);
    if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > max * MiB) throw Error();
    return bytes;
  }
  const original = await take('capture.json', 4, 'original');
  return audit(original, digest, top, {
    lesson, verify, hint,
    readPairs: async count => {
      hint('The selection includes an extra numbered source. Select only files from the same search.', 'extra');
      const expected = new Set();
      for (let n = 1; n <= count; n++) {
        expected.add('pack-' + n + '.v5');
        expected.add('receipt-' + n + '.json');
      }
      for (const name of selected) {
        if (/^(?:pack-[0-9]+\.v5|receipt-[0-9]+\.json)$/i.test(name) && !expected.delete(name)) throw Error();
      }
      const pairs = [];
      for (let n = 1; n <= count; n++) pairs.push({
        image: await take('pack-' + n + '.v5', 16, 'image', n),
        bundle: await take('receipt-' + n + '.json', 4, 'bundle', n),
      });
      return pairs;
    },
    readDisplay: () => take('display.json', 4, 'display'),
  });
}

export async function checkArchive(bytes, options, verify, hint) {
  hint('Choose an original search or worksheet ZIP. For a repacked ZIP, extract the files first.', 'archive');
  const files = await readArchive(bytes);
  return checkInputs(name => files.get(name), options, verify, hint, files.keys());
}
