// SPDX-License-Identifier: Apache-2.0
// Windows native pipes can return before synchronous file reads have drained
// the producer. Consume the fixture stream to EOF before parsing any row.
export async function readFixtures() {
  const limit = 64 * 1024 * 1024;
  let raw = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    raw += chunk;
    if (raw.length > limit) throw Error('Fixture stream exceeds 64 MiB');
  }
  if (Buffer.byteLength(raw) > limit) throw Error('Fixture stream exceeds 64 MiB');
  return raw;
}
