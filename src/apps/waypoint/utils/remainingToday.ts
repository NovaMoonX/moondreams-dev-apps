import { getLocalDayIndex } from '@/utils/dateRangeUtils';

import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { getLiveOutingId } from '@apps/waypoint/utils/eventGroups';
import { getCountedEndMs } from '@apps/waypoint/utils/timeFit';
import { getEventSortTime, getEventTime } from '@apps/waypoint/utils/tripTime';

/** Today's events that are not over yet (an event with no clock time counts), in time order, untimed last. An outing is one row: its stops are left out. */
export function getRemainingToday(
  trip: TripSpace,
  events: TimelineEvent[],
  now: number,
) {
  const todayIndex = getLocalDayIndex(trip.startDate, now);
  const toMs = (event: TimelineEvent) => getEventTime(trip, event).startMs;
  return events
    .filter((event) => {
      if (event.isArchived || event.eventType === 'FREE_TIME' || getLiveOutingId(event, events) !== null) return false;
      const time = getEventTime(trip, event);
      if (time.dayIndex !== todayIndex) return false;
      return (
        time.startMs === null ||
        getCountedEndMs({
          startMs: time.startMs,
          endMs: time.endMs,
          eventType: event.eventType,
        }) > now
      );
    })
    .sort(
      (first, second) =>
        (toMs(first) ?? Number.MAX_SAFE_INTEGER) -
          (toMs(second) ?? Number.MAX_SAFE_INTEGER) ||
        (getEventSortTime(trip, first) ?? '').localeCompare(
          getEventSortTime(trip, second) ?? '',
        ),
    );
}
