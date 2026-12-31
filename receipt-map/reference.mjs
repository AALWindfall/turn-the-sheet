// SPDX-License-Identifier: Apache-2.0
// A transcription aid for a separate channel. The selected files never
// provide this value. A bare digest leaves scope and row count to the reader.
const hex = /^[0-9a-f]{64}$/i;
const limit = /^(?:[1-9][0-9]{0,2}|1000)$/;

export function parseReference(text) {
  if (typeof text !== 'string') return null;
  if (hex.test(text)) return { digest: text.toLowerCase() };
  const [scope, count, digest, ...rest] = text.split(':');
  if (rest.length || !['delivery', 'worksheet'].includes(scope) ||
      (count !== 'all' && !limit.test(count)) || !hex.test(digest)) return null;
  return { scope, top: count === 'all' ? undefined : Number(count), digest: digest.toLowerCase() };
}

export function referenceCode(digest, top, lesson = false) {
  if (typeof digest !== 'string' || !hex.test(digest) || typeof lesson !== 'boolean' ||
      (top !== undefined && (!Number.isSafeInteger(top) || top < 1 || top > 1000))) throw Error();
  return [lesson ? 'worksheet' : 'delivery', top ?? 'all', digest.toLowerCase()].join(':');
}
