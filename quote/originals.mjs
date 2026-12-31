// SPDX-License-Identifier: Apache-2.0
// Two real recorded requests and two controlled edits to those same files.
// A and B use the same image, question and excerpt, but different receipt IDs.
import { check } from '../window-logic.mjs';
import { compareQuoteFiles } from './inspect.mjs';

export function originals({ runs, proposal }) {
  const a = runs['windows-first/' + proposal].pair;
  const b = runs['policy-only/main'].pair;
  check(a.image === b.image && a.stdout.at(-1) === 10);
  // Toggle exactly one CR, preserving the bytes of every other field.
  const crlf = a.stdout.at(-2) === 13;
  const stdout = new Uint8Array(a.stdout.length + (crlf ? -1 : 1));
  stdout.set(a.stdout.subarray(0, crlf ? -2 : -1));
  if (!crlf) stdout[stdout.length - 2] = 13;
  stdout[stdout.length - 1] = 10;
  const inputs = {
    saved: a, receipt: { ...a, bundle: b.bundle },
    both: b, ending: { ...a, stdout },
  };
  const cases = {};
  for (const [name, input] of Object.entries(inputs)) {
    const result = compareQuoteFiles(input, a);
    check(result.reviewed.pairMatched && result.reviewed.sameImage);
    cases[name] = result;
  }
  return { cases, inputs, crlf };
}
