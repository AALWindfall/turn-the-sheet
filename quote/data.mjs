// SPDX-License-Identifier: Apache-2.0
// Node-only input for the local replay and deterministic browser build.
import { readFileSync } from 'node:fs';
import { restore } from './cases.mjs';
const read = path => readFileSync(new URL(path, import.meta.url));
export const inputs = {
  recording: read('recording.json'), support: read('support-policy.v5'),
  windows: read('../windows.v5'), license: read('../LICENSE'),
};
export const records = restore(inputs);
export const framework = read('framework.json');
export const python = restore({ ...inputs, recording: framework }, 'python');
