import { formatDateShortUTC, formatTime } from '@/utils/formatUtils';
import { hasMovedOut } from '@apps/a-list/utils/openingLink';
import type { WatchlistRowData } from '@apps/a-list/utils/watchlistRows';

const weekdayFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
});

/** "Moved to Jan 1" for a movie that left the week its notification covered; null when it didn't. */
export const getMovedNote = (
  releaseDate: number | null,
  week: string | null,
) => {
  if (!hasMovedOut(releaseDate, week)) return null;
  return releaseDate === null
    ? 'No release date any more'
    : `Moved to ${formatDateShortUTC(releaseDate)}`;
};

/** What is true now of a movie a notification named; null leaves the usual release line. The date itself is on the row's own chip. */
export const getLinkedNote = (
  { item, isSeen, nextPlannedAt }: WatchlistRowData,
  week: string | null,
  now: number,
) => {
  if (isSeen) return null;
  if (nextPlannedAt === null) return getMovedNote(item.movie.releaseDate, week);
  const day =
    nextPlannedAt - now < 6 * 86_400_000
      ? `${weekdayFormatter.format(nextPlannedAt)} `
      : '';
  return `Planned ${day}${formatTime(nextPlannedAt)}`;
};
