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
  const dayLegs = useMemo(
    () =>
      eventId === null || dayIndex === null
        ? []
        : getDayLegs({ trip, events, stays, dayIndex }),
    [trip, events, stays, eventId, dayIndex],
  );
  const leg =
    dayLegs.find((candidate) => candidate.toEvent.id === eventId) ?? null;
  // The whole day is asked so every row of one day shares one lookup.
  const lookups = useMemo(
    () => dayLegs.flatMap((dayLeg) => getLegLookups(dayLeg)),
    [dayLegs],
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
