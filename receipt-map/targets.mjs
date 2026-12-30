// SPDX-License-Identifier: Apache-2.0
// These are teaching cases, not a classifier for arbitrary questions. The
// passage IDs are checked against the original plans in targets.test.mjs.
import { assess } from '../window-logic.mjs';

export const worksheetImage = '9bd0f6c0649229f1d5f5b2b4e94ab12b4403ac86dfca3c0ae084fafc3a9e80c8';
export const worksheet = 'Which paired observation can test both ends?';
export const fixtures = 'Why did my CRLF fixtures test fail?';
export const gitQuestion = 'Does Git change fixtures?';
const rule = {
  imageId: 'slate', objectId: 'sha256-e0290d586e46ff02dbd0a930e3e7f7cd0dbfecd475d157a619001d4984cca955',
  start: 1037, end: 1200,
};
const git = {
  imageId: 'skills', objectId: 'sha256-3722be135e76d2302f2a3e12be846028879832f58124929e996ca0b567901b00',
  start: 0, end: 201,
};
const worktree = {
  imageId: 'skills', objectId: 'sha256-4a8397a00a9f1a3da6c57cd3aed8b42ee83958fe7f58c2e0c2f02df5228cd8a6',
  start: 0, end: 313,
};
export function targetFor(query, companion) {
  if (companion === 'trialatlas' && query === gitQuestion) return git;
  if (companion === 'slate' && query === worksheet) return rule;
  if (companion === 'slate' && query === fixtures) return worktree;
  return null;
}
export function reading(task, hits, byRank) {
  const rows = hits.map(h => h.imageId === task.imageId ? h : { objectId: null });
  const { ok, ranks, issues } = assess([{ ...task, byRank }], rows);
  return { ok, rank: ranks[0], missing: issues[0]?.missing ?? 0 };
}
