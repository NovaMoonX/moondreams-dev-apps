// Coming back to Waybi or to the map, the spots kept from before are old until their reads answer again: they show
// greyed, as a spot getting old does, never as where someone is now (owner, Dec 29). Pure, with no imports, so
// scripts/checkMapReads.mjs runs it.

import type { Freshness } from '@/data/freshness';

/**
 * Every read listed in `ids` that holds something, marked `waiting` until its next answer replaces it. A read that
 * was refused or failed holds nothing to grey, so it stays as it was; so does one already waiting.
 */
export function markWaiting<R extends { waiting?: boolean; refused?: boolean; failed: boolean }>(
  all: Record<string, R>,
  ids: readonly string[],
): Record<string, R> {
  const marks = ids.filter((id) => {
    const read = all[id];
    return read !== undefined && !read.waiting && !read.refused && !read.failed;
  });
  if (marks.length === 0) return all;
  const next = { ...all };
  for (const id of marks) next[id] = { ...all[id], waiting: true };
  return next;
}

/**
 * How fresh a spot shows while its read is `waiting`: Live or recent reads as getting old (faded, "Last seen near…",
 * the look an old spot already has), so a kept spot never passes for now. Older spots, breaks and Hidden keep their
 * own look.
 */
export function notCurrentYet(freshness: Freshness, waiting: boolean): Freshness {
  if (!waiting) return freshness;
  return freshness === 'live' || freshness === 'recent' ? 'gettingOld' : freshness;
}
