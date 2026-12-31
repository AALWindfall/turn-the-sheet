// SPDX-License-Identifier: Apache-2.0
// A small ZIP writer for this experiment. Only STORE records, ASCII names,
// no archive input, no host paths and a fixed DOS date (1980-01-01).
const utf8 = new TextEncoder();
const names = /^(?:(?:plan|questions|policy)\.json|image\.v5|README\.txt|NOTICE|LICENSE|scope\/(?:report|visible-[1-6]-[12]|only-[1-6]-1)\.json|run\/(?:report|(?:before|after)-[1-8]-[1-6])\.json)$/;
const mapFiles = /^(?:(?:capture|display|first|paired|receipt-[1-8])\.json|pack-[1-8]\.v5|README\.txt|NOTICE|LICENSE)$/;
const hitFiles = /^(?:stdout\.json|image\.v5|receipt\.json|README\.txt|NOTICE|LICENSE)$/;
const quoteFiles = /^(?:evidence\.json|(?:skills|support-policy)\.v5|LICENSE|NOTICE|README\.txt|(?:policy-only|policy-first|windows-first)\/(?:main|pr4512|pr5132)\/(?:stdout|(?:skills|support-policy)\.(?:verify|cite|receipt))\.json)$/;
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
function crc32(data) {
  let n = -1;
  for (const value of data) n = table[(n ^ value) & 255] ^ (n >>> 8);
  return (n ^ -1) >>> 0;
}
function header(size) {
  const data = new Uint8Array(size);
  const view = new DataView(data.buffer);
  const short = (at, n) => view.setUint16(at, n, true);
  const long = (at, n) => view.setUint32(at, n, true);
  return { data, short, long };
}

export function archive(entries, kind = 'lab') {
  const allowed = kind === 'hit' ? hitFiles : kind === 'map' ? mapFiles : kind === 'quote' ? quoteFiles : names;
  const parts = [], index = [], seen = new Set();
  let offset = 0;
  if (!entries.length || entries.length > 64) throw new Error('Wrong file count');
  for (const { name, data } of entries) {
    if (typeof name !== 'string' || !allowed.test(name) || seen.has(name) ||
        !(data instanceof Uint8Array) || offset + data.length > 16 * 1024 * 1024) {
      throw new Error('Invalid export');
    }
    seen.add(name);
    const id = utf8.encode(name);
    const crc = crc32(data);
    const local = header(30);
    local.long(0, 0x04034b50);
    local.short(4, 20);
    local.short(12, 33);
    local.long(14, crc);
    local.long(18, data.length);
    local.long(22, data.length);
    local.short(26, id.length);
    parts.push(local.data, id, data);
    const central = header(46);
    central.long(0, 0x02014b50);
    central.short(4, 20);
    central.data.set(local.data.subarray(4), 6);
    central.long(42, offset);
    index.push(central.data, id);
    offset += local.data.length + id.length + data.length;
  }
  const end = header(22);
  end.long(0, 0x06054b50);
  end.short(8, entries.length);
  end.short(10, entries.length);
  end.long(12, index.reduce((n, p) => n + p.length, 0));
  end.long(16, offset);
  return new Blob([...parts, ...index, end.data], { type: 'application/zip' });
}
