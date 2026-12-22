import type { Viewing, WatchlistItem } from '@apps/a-list/types';

export interface WatchlistRowData {
  item: WatchlistItem;
  isSeen: boolean;
  /** Derived from the item; older items lack the field. */
  isArchived: boolean;
  seenCount: number;
  /** The earliest planned showing still ahead, if any. */
  nextPlannedAt: number | null;
  nextPlannedId: string | null;
  /** The latest seen showing, if any. */
  lastWatchedAt: number | null;
}

/** Joins each item with its viewings; "seen" is derived, never stored, so it can't drift. */
export function buildWatchlistRows(
  items: WatchlistItem[],
  viewings: Viewing[],
  now: number,
): WatchlistRowData[] {
  const byMovie = viewings.reduce<Record<string, Viewing[]>>(
    (groups, viewing) => ({
      ...groups,
      [viewing.movieKey]: [...(groups[viewing.movieKey] ?? []), viewing],
    }),
    {},
  );

  const result = items.map((item) => {
    const movieViewings = byMovie[item.movieKey] ?? [];
    const seenTimes = movieViewings
      .filter((viewing) => viewing.status === 'SEEN')
      .map((viewing) => viewing.showtimeAt);
    const nextPlanned = movieViewings
      .filter(
        (viewing) => viewing.status === 'PLANNED' && viewing.showtimeAt >= now,
      )
      .reduce<Viewing | null>(
        (earliest, viewing) =>
          earliest === null || viewing.showtimeAt < earliest.showtimeAt
            ? viewing
            : earliest,
        null,
      );
    return {
      item,
      isSeen: seenTimes.length > 0,
      isArchived: (item.archivedAt ?? null) !== null,
      seenCount: seenTimes.length,
      nextPlannedAt: nextPlanned?.showtimeAt ?? null,
      nextPlannedId: nextPlanned?.id ?? null,
      lastWatchedAt: seenTimes.length > 0 ? Math.max(...seenTimes) : null,
    };
  });
  return result;
}
