import { getDayCount } from '@/utils/dateRangeUtils';

import type { TripSpace } from '@apps/waypoint/types';
import { toTripDayTime, toTripMoment } from '@apps/waypoint/utils/tripTime';

export type AlbumAsk = 'SET_UP' | 'TODAY' | 'AFTER';

const SET_UP_LEAD_DAYS = 14;
export const AFTER_DAYS = 14;
const EVENING_TIME = '18:00';

/** The instant a trip day begins, or `null` when its zone can't be read. */
function getTripDayStart(trip: TripSpace, dayIndex: number) {
  return toTripMoment(trip, dayIndex, '00:00');
}

/** The moment a "I've added my photos" counts from at `now`: today's trip-day start, or the last day's from then on. `null` before the trip. */
export function getPhotosSince(trip: TripSpace, now: number) {
  const { dayIndex } = toTripDayTime(trip, now);
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  return dayIndex < 0 ? null : getTripDayStart(trip, Math.min(dayIndex, dayCount - 1));
}

export function hasAddedPhotos(trip: TripSpace, uid: string, since: number | null) {
  return since !== null && (trip.photosAddedBy[uid] ?? 0) >= since;
}

/** How many current members said they added theirs by the end of the trip. */
export function getPhotosAddedCount(trip: TripSpace) {
  const lastDayStart = getTripDayStart(trip, getDayCount(trip.startDate, trip.endDate) - 1);
  const uids = Object.keys(trip.members);
  return {
    added: uids.filter((uid) => hasAddedPhotos(trip, uid, lastDayStart)).length,
    total: uids.length,
  };
}

/** "3 of 5 have added their photos"; `null` on a trip of one, where a count says nothing. */
export function formatPhotosAddedCount({ added, total }: { added: number; total: number }) {
  if (total <= 1) return null;
  if (added === 0) return 'No one has added their photos yet';
  return `${added} of ${total} ${added === 1 ? 'has' : 'have'} added their photos`;
}

/** Which album row a person sees on the trip's Overview right now, by the trip's own day and clock. */
export function getAlbumAsk(trip: TripSpace, currentUserId: string, now: number): AlbumAsk | null {
  const { dayIndex, time } = toTripDayTime(trip, now);
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const role = trip.members[currentUserId]?.role;
  const canSetUp = role === 'ADMIN' || role === 'EDITOR';
  if (trip.isArchived || dayIndex >= dayCount + AFTER_DAYS) return null;
  if (trip.sharedAlbumUrl === null) {
    return canSetUp && dayIndex >= -SET_UP_LEAD_DAYS ? 'SET_UP' : null;
  }
  if (hasAddedPhotos(trip, currentUserId, getPhotosSince(trip, now))) return null;
  if (dayIndex >= dayCount) return 'AFTER';
  return dayIndex >= 0 && time >= EVENING_TIME ? 'TODAY' : null;
}
