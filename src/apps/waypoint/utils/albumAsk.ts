import { getDayCount } from '@/utils/dateRangeUtils';

import type { TripSpace } from '@apps/waypoint/types';
import { toTripDayTime } from '@apps/waypoint/utils/tripTime';

export type AlbumAsk = 'SET_UP' | 'TODAY' | 'AFTER';

const SET_UP_LEAD_DAYS = 14;
const AFTER_DAYS = 14;
const EVENING_TIME = '18:00';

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
  if (dayIndex >= dayCount) return 'AFTER';
  return dayIndex >= 0 && time >= EVENING_TIME ? 'TODAY' : null;
}
