import { useSyncExternalStore } from 'react';

import { useNow } from '@/hooks/useNow';
import { useLocalStoragePreference } from '@/hooks/useLocalStoragePreference';
import { useAppSelector } from '@/store';
import { getDayCount, getLocalDayIndex } from '@/utils/dateRangeUtils';
import {
  getTripStatus,
  selectSortedTimelineEvents,
} from '@apps/waypoint/store/selectors';
import { useShownTravelInfos } from '@apps/waypoint/hooks/useShownTravelInfos';
import { canWriteTravel } from '@apps/waypoint/store/actions/travelInfoActions';
import type { TripSpace } from '@apps/waypoint/types';
import { isEventForMember } from '@apps/waypoint/utils/attendeeCalculators';
import { getJourneyFor } from '@apps/waypoint/utils/travelInfo';
import { getEventTime, isRelativeTrip } from '@apps/waypoint/utils/tripTime';

export type Leg = 'arrival' | 'departure';

const neverAskListeners = new Set<() => void>();
const neverAskKey = (tripId: string, uid: string) =>
  `waypoint:travelPromptNever:${tripId}:${uid}`;
const readNeverAsk = (key: string) => {
  try {
    return localStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
};
const neverAskMemory = new Set<string>();

/** Stops the own-travel ask on this device, for every screen showing it. */
export function setNeverAskTravel(tripId: string, uid: string, next: boolean) {
  const key = neverAskKey(tripId, uid);
  if (next) neverAskMemory.add(key);
  else neverAskMemory.delete(key);
  try {
    localStorage.setItem(key, String(next));
  } catch {
    // The in-memory set still holds the choice for this visit.
  }
  neverAskListeners.forEach((listener) => listener());
}

function useNeverAskTravel(tripId: string, uid: string) {
  const key = neverAskKey(tripId, uid);
  const isNeverAsk = useSyncExternalStore(
    (listener) => {
      neverAskListeners.add(listener);
      return () => neverAskListeners.delete(listener);
    },
    () => neverAskMemory.has(key) || readNeverAsk(key),
  );
  return [
    isNeverAsk,
    (next: boolean) => setNeverAskTravel(tripId, uid, next),
  ] as const;
}

/** The own-travel ask's state, for the card, the Needs you row and the welcome step. */
export function useTravelAsk(trip: TripSpace, currentUserId: string) {
  const now = useNow();
  const events = useAppSelector(selectSortedTimelineEvents);
  const travelInfos = useShownTravelInfos();
  const isLoaded = useAppSelector(
    (state) =>
      state.waypoint.travelInfo.loaded &&
      state.waypoint.travelInfo.tripId === trip.id,
  );
  const memberIds = Object.keys(trip.members);
  const [isDismissed, setIsDismissed] = useLocalStoragePreference(
    `waypoint:travelPrompt:${trip.id}:${currentUserId}`,
    false,
  );
  const [isNeverAsk, setIsNeverAsk] = useNeverAskTravel(trip.id, currentUserId);

  const isVisible =
    canWriteTravel(trip, currentUserId, [currentUserId]) &&
    isRelativeTrip(trip) &&
    !trip.isArchived &&
    getTripStatus(trip, now) !== 'PAST';

  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const todayIndex = getLocalDayIndex(trip.startDate, now);
  const myTravel = isVisible
    ? events.filter(
        (event) =>
          !event.isArchived &&
          event.eventType === 'TRAVEL' &&
          isEventForMember(event, memberIds, currentUserId),
      )
    : [];
  const there = getJourneyFor(travelInfos, currentUserId, 'THERE');
  const home = getJourneyFor(travelInfos, currentUserId, 'HOME');
  const hasArrival =
    there !== null ||
    todayIndex > 1 ||
    myTravel.some(
      (event) =>
        (getEventTime(trip, event).endDayIndex ?? Number.POSITIVE_INFINITY) <=
        1,
    );
  const hasDeparture =
    home !== null ||
    myTravel.some(
      (event) => (getEventTime(trip, event).dayIndex ?? -1) >= dayCount - 2,
    );
  const missing: Leg[] =
    !isVisible || !isLoaded
      ? []
      : [
          ...(hasArrival ? [] : (['arrival'] as const)),
          ...(hasDeparture ? [] : (['departure'] as const)),
        ];
  const notSure: Leg[] = !isVisible
    ? []
    : [
        ...(there?.way === 'NOT_SURE' ? (['arrival'] as const) : []),
        ...(home?.way === 'NOT_SURE' ? (['departure'] as const) : []),
      ];

  return {
    isVisible,
    missing,
    notSure,
    isDismissed,
    setIsDismissed,
    isNeverAsk,
    setIsNeverAsk,
  };
}
