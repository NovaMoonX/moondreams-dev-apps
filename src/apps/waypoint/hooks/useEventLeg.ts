import { useMemo } from 'react';

import { useAppSelector } from '@/store';

import { useLegRoutes } from '@apps/waypoint/queries/legRouteQueries';
import {
  selectStays,
  selectTimelineEvents,
  selectTravelInfos,
} from '@apps/waypoint/store/selectors';
import type { TripSpace } from '@apps/waypoint/types';
import {
  getDayLegs,
  getLegLookups,
  getLegMinutes,
  type DayLeg,
} from '@apps/waypoint/utils/legs';

/** The saved trip into an event from the stop before it (or the stay) and its minutes when known (none for a booked flight or boat, which has times instead); `null`s until `eventId` and its day are given. */
export function useEventLeg(
  trip: TripSpace,
  eventId: string | null,
  dayIndex: number | null,
): { leg: DayLeg | null; outLeg: DayLeg | null; minutes: number | null } {
  const events = useAppSelector(selectTimelineEvents);
  const stays = useAppSelector(selectStays);
  const travelInfos = useAppSelector(selectTravelInfos);
  const dayLegs = useMemo(
    () =>
      eventId === null || dayIndex === null
        ? []
        : getDayLegs({ trip, events, stays, dayIndex, travelInfos }),
    [trip, events, stays, travelInfos, eventId, dayIndex],
  );
  const leg =
    dayLegs.find((candidate) => candidate.toEvent.id === eventId) ?? null;
  const outLeg =
    dayLegs.find(
      (candidate) =>
        candidate.fromEvent?.id === eventId && candidate.booking !== null,
    ) ?? null;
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
    outLeg,
    minutes:
      leg === null || leg.booking !== null
        ? null
        : getLegMinutes(leg, answers).minutes,
  };
}
