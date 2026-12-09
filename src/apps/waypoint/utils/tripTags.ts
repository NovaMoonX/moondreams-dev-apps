import { createOptionMatcher, toDisplayCase } from '@/utils/optionMatchUtils';

import type { TripSpace } from '@apps/waypoint/types';

/** The most tags a trip keeps; the trip's rules hold the same cap. */
export const TRIP_TAG_LIMIT = 3;
export const TRIP_TAG_MAX_LENGTH = 24;

const tagMatcher = createOptionMatcher<string>({ foldPlurals: true, typos: false });

/** The tags with a typed one added, in the spelling already used on another trip ("birthday" keeps "Birthday") or else in sentence case; unchanged when it is empty, already there or the trip is full. */
export function addTripTag(
  tags: readonly string[],
  text: string,
  usedElsewhere: readonly string[],
): string[] {
  const typed = text.trim().slice(0, TRIP_TAG_MAX_LENGTH).trim();
  if (typed === '' || tags.length >= TRIP_TAG_LIMIT) return [...tags];
  const known =
    tagMatcher.match(typed, [...tags, ...usedElsewhere]) ??
    toDisplayCase(typed, { keepAcronyms: true, keepMixedCase: true });
  return tags.some((tag) => tag.toLowerCase() === known.toLowerCase())
    ? [...tags]
    : [...tags, known];
}

/** The tags the person gave their other trips, most used first, leaving out the ones this trip has. */
export function getOtherTripTags(
  trips: readonly TripSpace[],
  tripId: string | null,
  tags: readonly string[],
): string[] {
  const counts = trips
    .filter((trip) => trip.id !== tripId)
    .flatMap((trip) => trip.tags)
    .reduce<Map<string, { tag: string; count: number }>>((found, tag) => {
      const key = tag.toLowerCase();
      const entry = found.get(key);
      return found.set(key, { tag: entry?.tag ?? tag, count: (entry?.count ?? 0) + 1 });
    }, new Map());
  const taken = new Set(tags.map((tag) => tag.toLowerCase()));
  return Array.from(counts.entries())
    .filter(([key]) => !taken.has(key))
    .sort((a, b) => b[1].count - a[1].count)
    .map(([, entry]) => entry.tag);
}

/** One quiet line for a trip's tags ("For the guys · Birthday"), or `null` with none. */
export const formatTripTags = (tags: readonly string[]) =>
  tags.length === 0 ? null : tags.join(' · ');
