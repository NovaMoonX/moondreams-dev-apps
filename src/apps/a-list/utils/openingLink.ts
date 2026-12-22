import { fromDateInputValue } from '@/utils/dateInputUtils';
import {
  LINK_ADD_PARAM,
  LINK_MOVIES_PARAM,
  LINK_WEEK_PARAM,
} from '@apps/a-list/constants';

const WEEK_MS = 7 * 86_400_000;

/** The movies a notification was about, once each, in its order. */
export function getLinkedMovieKeys(searchParams: URLSearchParams): string[] {
  const keys = (searchParams.get(LINK_MOVIES_PARAM) ?? '')
    .split(',')
    .filter((key) => key !== '');
  return Array.from(new Set(keys));
}

/** Whether a release left the week a notification covered, which starts on `week` (a "YYYY-MM-DD" Friday); false when the link names no week. */
export function hasMovedOut(
  releaseDate: number | null,
  week: string | null,
): boolean {
  const from = week === null ? null : (fromDateInputValue(week) ?? null);
  if (from === null || Number.isNaN(from)) return false;
  return (
    releaseDate === null ||
    releaseDate < from ||
    releaseDate >= from + WEEK_MS
  );
}

/** The current address without what a notification's link added to it. */
export function getAddressWithoutLink() {
  const url = new URL(window.location.href);
  [LINK_MOVIES_PARAM, LINK_WEEK_PARAM, LINK_ADD_PARAM].forEach((param) =>
    url.searchParams.delete(param),
  );
  return url;
}
