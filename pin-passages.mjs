// SPDX-License-Identifier: Apache-2.0
// Author a test *before* seeing either reader's search results. Do not infer
// what is required from the hits that happened to be returned.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { file, json } from './read-window.mjs';
import { DraftError, requireDraft, draftPlan } from './passage-plan.mjs';

const core = await import('@knolo/core').catch(() => null);
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const MiB = 1024 * 1024;

export function pinPassages(imageBytes, policyBytes, questions) {
  return draftPlan(core, digest, imageBytes, policyBytes, questions).plan;
}

function main(args) {
  const [image, policy, request, action, saved] = args;
  const check = args.length === 5 && action === '--check';
  requireDraft((check || args.length === 4) && (check ? saved : action) && !(check ? saved : action).startsWith('-'),
    'Run node pin-passages.mjs IMAGE POLICY QUESTIONS [--check] PLAN');
  let phase = 'Check the three input files and the question format.';
  try {
    const draft = pinPassages(file(image, 32 * MiB), file(policy, MiB), json(file(request, MiB)));
    const bytes = Buffer.from(JSON.stringify(draft, null, 2) + '\n');
    requireDraft(bytes.length <= MiB, 'Draft is larger than 1 MiB. Split the questions into smaller plans.');
    if (check) {
      phase = 'The saved plan does not match the supplied questions, image and policy.';
      assert.deepEqual(json(file(saved, MiB)), draft);
      console.error('Confirmed all ' + draft.cases.length + ' cases. No searches were run.');
    } else {
      phase = 'Use a new plan file in a writable private directory. Existing files are never replaced.';
      writeFileSync(action, bytes, { mode: 0o600, flag: 'wx' });
      console.error('Drafted ' + draft.cases.length + ' cases. Review the pins and requirements before testing.');
    }
  } catch (error) {
    if (error instanceof DraftError) throw error;
    throw new DraftError(phase);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error('Stopped. ' + (error instanceof DraftError ? error.message : 'Check the inputs.'));
    process.exitCode = 2;
  }
}
