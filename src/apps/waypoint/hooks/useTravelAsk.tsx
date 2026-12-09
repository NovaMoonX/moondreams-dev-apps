import { useNow } from '@/hooks/useNow';
import { useLocalStoragePreference } from '@/hooks/useLocalStoragePreference';
import { useAppSelector } from '@/store';
import { getDayCount, getLocalDayIndex } from '@/utils/dateRangeUtils';
import {
  getTripStatus,
  selectSortedTimelineEvents,
  selectTravelInfos,
} from '@apps/waypoint/store/selectors';
import { canWriteTravel } from '@apps/waypoint/store/actions/travelInfoActions';
import type { TripSpace } from '@apps/waypoint/types';
import { isEventForMember } from '@apps/waypoint/utils/attendeeCalculators';
import { getJourneyFor } from '@apps/waypoint/utils/travelInfo';
import { getEventTime, isRelativeTrip } from '@apps/waypoint/utils/tripTime';

export type Leg = 'arrival' | 'departure';

/** The own-travel ask's state, for the card, the Needs you row and the welcome step. */
export function useTravelAsk(trip: TripSpace, currentUserId: string) {
  const now = useNow();
  const events = useAppSelector(selectSortedTimelineEvents);
  const travelInfos = useAppSelector(selectTravelInfos);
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
  const [isNeverAsk, setIsNeverAsk] = useLocalStoragePreference(
    `waypoint:travelPromptNever:${trip.id}:${currentUserId}`,
    false,
  );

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
