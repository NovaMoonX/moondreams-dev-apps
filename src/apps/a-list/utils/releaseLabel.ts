import { formatDateUTC, formatNearDayUTC } from '@/utils/formatUtils';

/** "Opens in 3 days" / "Released 2 days ago" within a few days, else "Opens March 1" / "Released March 1"; both arguments are date-only (UTC midnight). */
export function getReleaseLabel(
  releaseDate: number | null,
  todayDay: number,
): string {
  if (releaseDate === null) return 'Release date not announced';
  const when = formatNearDayUTC(releaseDate, todayDay, (day) =>
    formatDateUTC(day),
  );
  return `${releaseDate >= todayDay ? 'Opens' : 'Released'} ${when}`;
}
