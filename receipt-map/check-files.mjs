// SPDX-License-Identifier: Apache-2.0
// No paths, programs or URLs from the documents are followed.
import assert from 'node:assert/strict';
import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { file } from '../read-file.mjs';
import { archiveLimit } from './archive.mjs';
import { checkArchive, checkInputs } from './input.mjs';
import { parseReference } from './reference.mjs';

// A single reference includes scope and count. Never silently resolve a
// conflict with the old --top or --worksheet syntax. A separate --display
// is available only for a directory, never a substitution inside a ZIP.
export async function checkDirectory(parameters, verifyEvidence, explain) {
  const [input, text, ...args] = parameters;
  const parsed = parseReference(text);
  assert.ok(input && parsed);
  const { scope, digest } = parsed;
  let top = parsed.top, custom, lesson = scope === 'worksheet';
  while (args.length) {
    if (!scope && !lesson && args[0] === '--worksheet') {
      lesson = true;
      args.shift();
      continue;
    }
    const [key, value] = args.splice(0, 2);
    assert.ok(value && !value.startsWith('-'));
    if (key === '--display' && custom === undefined) custom = value;
    else if (!scope && key === '--top' && top === undefined && /^[1-9][0-9]{0,3}$/.test(value) && +value <= 1000) top = +value;
    else assert.fail();
  }

  explain('Check the folder or original ZIP and your independently saved reference.');
  const options = { digest, top, lesson };
  const st = lstatSync(input);
  if (st.isFile()) {
    explain('Choose an original ZIP up to 16 MiB of content. Use --display only with a directory.');
    assert.ok(custom === undefined);
    return checkArchive(file(input, archiveLimit), options, verifyEvidence, explain);
  }
  assert.ok(st.isDirectory());
  const read = (name, max) => file(name === 'display.json' && custom ? custom : join(input, name), max);
  return checkInputs(read, options, verifyEvidence, explain);
}
