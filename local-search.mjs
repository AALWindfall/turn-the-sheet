// SPDX-License-Identifier: Apache-2.0
// One temporary filesystem per search. The second image is available only
// to the two-pack experiment with the checked public inputs.
import { imagePath, companionPath, mount, clear } from './memory-io.mjs';
import { searchChecked } from './search-checked.mjs';

export async function searchMemory(sources, version, limit, query, imageIds) {
  const [primary, other] = sources;
  mount(primary.image, primary.policy, other?.image);
  try {
    const mounted = sources.map((s, i) => ({ ...s, path: i ? companionPath : imagePath }));
    return await searchChecked('/test', mounted, version, limit, query, imageIds);
  } finally {
    clear();
  }
}

export async function searchOnce(context, version, limit, query) {
  const { verified } = await searchMemory([context], version, limit, query, [context.plan.imageId]);
  return verified[0];
}
