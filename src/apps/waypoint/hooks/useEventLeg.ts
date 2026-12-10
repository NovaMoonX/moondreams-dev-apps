import { useMemo } from 'react';

import { useAppSelector } from '@/store';

import { useLegRoutes } from '@apps/waypoint/queries/legRouteQueries';
import {
  selectStays,
  selectTimelineEvents,
} from '@apps/waypoint/store/selectors';
import type { TripSpace } from '@apps/waypoint/types';
import {
  getDayLegs,
  getLegLookups,
  getLegMinutes,
  type DayLeg,
} from '@apps/waypoint/utils/legs';

/** The saved trip into an event from the stop before it (or the stay) and its minutes when known; `null`s until `eventId` and its day are given. */
export function useEventLeg(
  trip: TripSpace,
  eventId: string | null,
  dayIndex: number | null,
): { leg: DayLeg | null; minutes: number | null } {
  const events = useAppSelector(selectTimelineEvents);
  const stays = useAppSelector(selectStays);
  const leg = useMemo(
    () =>
      eventId === null || dayIndex === null
        ? null
        : (getDayLegs({ trip, events, stays, dayIndex }).find(
            (candidate) => candidate.toEvent.id === eventId,
          ) ?? null),
    [trip, events, stays, eventId, dayIndex],
  );
  const lookups = useMemo(
    () => (leg === null ? [] : getLegLookups(leg)),
    [leg],
  );
  const { answers } = useLegRoutes({
    tripId: trip.id,
    lookups,
    isEnabled: lookups.length > 0,
  });
  return {
    leg,
    minutes: leg === null ? null : getLegMinutes(leg, answers).minutes,
  };
}
