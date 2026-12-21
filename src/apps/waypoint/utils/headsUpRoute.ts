import type { Stay, TimelineEvent, TripSpace } from '@apps/waypoint/types';
import type { HeadsUpRoute } from '@apps/waypoint/utils/headsUp';
import {
  getHaversineKm,
  getLegMinutes,
  getNightStay,
  type DayLeg,
  type RouteAnswer,
} from '@apps/waypoint/utils/legs';
import {
  getEventArriveByMs,
  getEventTime,
  getStayTime,
} from '@apps/waypoint/utils/tripTime';

const AT_STAY_KM = 0.1;

const isAtStay = (event: TimelineEvent, stay: Stay) => {
  const placeId = stay.place?.placeId ?? null;
  if (placeId !== null && event.place?.placeId === placeId) return true;
  return (
    stay.latitude !== null &&
    stay.longitude !== null &&
    event.latitude !== null &&
    event.longitude !== null &&
    getHaversineKm(
      { placeId: null, latitude: stay.latitude, longitude: stay.longitude },
      { placeId: null, latitude: event.latitude, longitude: event.longitude },
    ) < AT_STAY_KM
  );
};

/** The viewer's stops on a day against the stay they sleep at that night, from the legs already worked out; `null` with no stay that night. */
export function buildHeadsUpRoute({
  trip,
  stays,
  events,
  legs,
  answers,
  dayIndex,
  eventIds,
}: {
  trip: TripSpace;
  stays: Stay[];
  events: TimelineEvent[];
  legs: DayLeg[];
  answers: Record<string, RouteAnswer>;
  dayIndex: number;
  eventIds: string[];
}): HeadsUpRoute | null {
  const tonight = getNightStay(stays, dayIndex + 1, trip);
  if (tonight === null) return null;
  return {
    checkInAt: getStayTime(trip, tonight).checkInMs,
    stops: eventIds.flatMap((id) => {
      const event = events.find((other) => other.id === id);
      const arriveAt =
        event === undefined
          ? null
          : (getEventArriveByMs(trip, event) ??
            getEventTime(trip, event).startMs);
      if (event === undefined || arriveAt === null) return [];
      const leg = legs.find((candidate) => candidate.toEvent.id === id);
      return [
        {
          eventId: id,
          arriveAt,
          legMinutes:
            leg === undefined || leg.booking !== null
              ? null
              : getLegMinutes(leg, answers).minutes,
          isFromStay: leg?.from.kind === 'STAY' && leg.from.id === tonight.id,
          passesStay:
            leg?.viaStay != null ||
            event.viaStayMinutes != null ||
            isAtStay(event, tonight),
        },
      ];
    }),
  };
}
