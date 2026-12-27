// SPDX-License-Identifier: Apache-2.0
// One experiment per worker. Yield between searches so that edits or a
// cancel can stop a run without interrupting the browser's worker startup.
import { experiment } from './lab-engine.mjs';

let running = false;
let cancelled = false;

async function tick(progress) {
  self.postMessage({ progress });
  await new Promise((resolve) => setTimeout(resolve, 0));
  return !cancelled;
}

self.addEventListener('message', async ({ data }) => {
  if (data?.cancel === true) {
    cancelled = true;
    return;
  }
  if (running) return;
  running = true;
  try {
    const answer = await experiment(data, tick);
    if (cancelled || answer.cancelled) {
      self.postMessage({ cancelled: true });
      return;
    }
    const transfers = [];
    if (answer.author) transfers.push(answer.author.raw.buffer);
    if (answer.saved) transfers.push(answer.saved.buffer, ...answer.exports.map((e) => e.data.buffer));
    self.postMessage({ answer }, transfers);
  } catch {
    self.postMessage({ answer: { error: 'FORMAT' } });
  } finally {
    self.close();
  }
});
