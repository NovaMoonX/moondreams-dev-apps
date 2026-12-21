import { getEventAttendeeIds } from '@apps/waypoint/utils/attendeeCalculators';
import { formatEventTitle } from '@apps/waypoint/utils/eventTitle';
import {
  findLegBooking,
  readBookedLeg,
  type BookedLeg,
} from '@apps/waypoint/utils/bookedLegs';
import { getCountedEndMs } from '@apps/waypoint/utils/timeFit';
import {
  getEventArriveByMs,
  getEventTime,
  getStayTime,
} from '@apps/waypoint/utils/tripTime';
import type {
  LegMode,
  RouteSettings,
  Stay,
  StoredLeg,
  TimelineEvent,
  TravelInfo,
  TripSpace,
} from '@apps/waypoint/types';

const MINUTE_MS = 60_000;
const TRANSIT_ROUND_MS = 15 * MINUTE_MS;
const WALK_KM_LIMIT = 1.2;
const WALK_WINDING = 1.3;
const WALK_KM_PER_HOUR = 4.8;
const ESTIMATED_WALK_LIMIT_MINUTES = 15;
const KM_PER_MILE = 1.609344;
const SAME_PLACE_KM = 0.05;
const MILE_REGIONS = ['US', 'LR', 'MM'];

export const LEG_MODES: LegMode[] = [
  'DRIVE',
  'WALK',
  'BIKE',
  'TRANSIT',
  'SCOOTER',
  'BOAT',
  'FLIGHT',
];

export type RouteMode = 'DRIVE' | 'WALK' | 'BICYCLE' | 'TRANSIT';

export interface LegPoint {
  placeId: string | null;
  latitude: number;
  longitude: number;
}

export interface LegEnd {
  kind: 'EVENT' | 'STAY';
  id: string;
  name: string;
  point: LegPoint;
}

export interface DayLeg {
  key: string;
  fromEventId: string;
  from: LegEnd;
  to: LegEnd;
  fromEvent: TimelineEvent | null;
  toEvent: TimelineEvent;
  km: number;
  mode: LegMode;
  isChosen: boolean;
  typedMinutes: number | null;
  booking: BookedLeg | null;
  viaStay: LegEnd | null;
  viaStayMinutes: number | null;
  departAt: number | null;
  gapMinutes: number | null;
  driveAvoid: string;
}

export interface RouteLookup {
  key: string;
  mode: RouteMode;
  from: LegPoint;
  to: LegPoint;
  departAt: number | null;
}

export interface RouteAnswer {
  minutes: number | null;
  meters: number | null;
}

export type LegMinutesSource = 'TYPED' | 'BOOKING' | 'ESTIMATE' | 'ROUTES';

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

export function getHaversineKm(a: LegPoint, b: LegPoint) {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLng = toRadians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) *
      Math.cos(toRadians(b.latitude)) *
      Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const defaultLegMode = (
  km: number,
  settings: RouteSettings | null,
): LegMode => (km <= WALK_KM_LIMIT ? 'WALK' : (settings?.usualMode ?? 'DRIVE'));

export const estimateWalkMinutes = (km: number) =>
  Math.max(1, Math.round(((km * WALK_WINDING) / WALK_KM_PER_HOUR) * 60));

export const isEstimatedWalk = (km: number) =>
  estimateWalkMinutes(km) < ESTIMATED_WALK_LIMIT_MINUTES;

export function toRouteMode(mode: LegMode): RouteMode | null {
  if (mode === 'BIKE' || mode === 'SCOOTER') return 'BICYCLE';
  if (mode === 'BOAT' || mode === 'FLIGHT') return null;
  return mode;
}

export const readStoredLeg = (
  event: Pick<TimelineEvent, 'travelFromPrevious'>,
  fromEventId: string,
): StoredLeg | null =>
  event.travelFromPrevious?.fromEventId === fromEventId
    ? {
        ...event.travelFromPrevious,
        travelInfoId: event.travelFromPrevious.travelInfoId ?? null,
      }
    : null;

const toStayEnd = (stay: Stay): LegEnd | null =>
  stay.latitude === null || stay.longitude === null
    ? null
    : {
        kind: 'STAY',
        id: stay.id,
        name: stay.name,
        point: {
          placeId: stay.place?.placeId ?? null,
          latitude: stay.latitude,
          longitude: stay.longitude,
        },
      };

const toEventEnd = (event: TimelineEvent): LegEnd | null =>
  event.latitude === null || event.longitude === null
    ? null
    : {
        kind: 'EVENT',
        id: event.id,
        name: formatEventTitle(event),
        point: {
          placeId: event.place?.placeId ?? null,
          latitude: event.latitude,
          longitude: event.longitude,
        },
      };

/** The stay slept at the night before a day, with a place to drive to. */
export function getNightStay(
  stays: Stay[],
  dayIndex: number,
  trip?: TripSpace,
): Stay | null {
  return (
    stays.find((stay) => {
      const checkIn = trip
        ? getStayTime(trip, stay).checkIn.dayIndex
        : stay.checkInDayIndex;
      const checkOut = trip
        ? getStayTime(trip, stay).checkOut.dayIndex
        : stay.checkOutDayIndex;
      return (
        checkIn !== null &&
        checkOut !== null &&
        checkIn < dayIndex &&
        dayIndex <= checkOut &&
        toStayEnd(stay) !== null
      );
    }) ?? null
  );
}

const isSamePlace = (a: LegPoint, b: LegPoint) =>
  (a.placeId !== null && a.placeId === b.placeId) ||
  getHaversineKm(a, b) < SAME_PLACE_KM;

interface Stop {
  event: TimelineEvent;
  startMs: number;
  endMs: number | null;
}

function getDayStops(
  trip: TripSpace,
  events: TimelineEvent[],
  dayIndex: number,
): Stop[] {
  return events
    .flatMap((event) => {
      if (
        event.isArchived ||
        event.isPlaceholder === true ||
        event.outingId != null ||
        event.eventType === 'FREE_TIME' ||
        event.eventType === 'OUTING' ||
        event.eventType === 'TRAVEL'
      ) {
        return [];
      }
      const time = getEventTime(trip, event);
      return time.dayIndex === dayIndex &&
        time.startMs !== null &&
        time.startTime !== null
        ? [{ event, startMs: time.startMs, endMs: time.endMs }]
        : [];
    })
    .sort((first, second) => first.startMs - second.startMs);
}

const getDayTravelStarts = (
  trip: TripSpace,
  events: TimelineEvent[],
  dayIndex: number,
) =>
  events.flatMap((event) => {
    if (event.isArchived || event.eventType !== 'TRAVEL') return [];
    const time = getEventTime(trip, event);
    return time.dayIndex === dayIndex && time.startMs !== null
      ? [time.startMs]
      : [];
  });

/** The legs between a day's stops, plus one from the night's stay to the first stop; a gap the group's own travel already covers has none. */
export function getDayLegs({
  trip,
  events,
  stays,
  dayIndex,
  travelInfos = [],
}: {
  trip: TripSpace;
  events: TimelineEvent[];
  stays: Stay[];
  dayIndex: number;
  travelInfos?: readonly TravelInfo[];
}): DayLeg[] {
  const memberIds = Object.keys(trip.members);
  const nightStay = getNightStay(stays, dayIndex, trip);
  const stayEnd = nightStay === null ? null : toStayEnd(nightStay);
  const stops = getDayStops(trip, events, dayIndex);
  const travelStarts = getDayTravelStarts(trip, events, dayIndex);
  return stops.flatMap((stop, index): DayLeg[] => {
    const to = toEventEnd(stop.event);
    if (to === null) return [];
    const previous = index === 0 ? null : stops[index - 1];
    const sinceMs = previous?.startMs ?? -Infinity;
    if (travelStarts.some((ms) => ms >= sinceMs && ms < stop.startMs))
      return [];
    const from = previous === null ? stayEnd : toEventEnd(previous.event);
    if (from === null) return [];
    if (previous !== null) {
      const sharedIds = getEventAttendeeIds(previous.event, memberIds);
      if (
        !getEventAttendeeIds(stop.event, memberIds).some((uid) =>
          sharedIds.includes(uid),
        )
      )
        return [];
    }
    const fromEventId =
      previous === null ? `stay:${from.id}` : previous.event.id;
    const km = getHaversineKm(from.point, to.point);
    const readLeg = readStoredLeg(stop.event, fromEventId);
    const isDangling =
      readLeg !== null &&
      (readLeg.mode === 'FLIGHT' || readLeg.mode === 'BOAT') &&
      readLeg.travelInfoId !== null &&
      readLeg.typedMinutes == null &&
      !travelInfos.some((info) => info.id === readLeg.travelInfoId);
    const stored = isDangling ? null : readLeg;
    const mode = stored?.mode ?? defaultLegMode(km, trip.routeSettings ?? null);
    const viaStay =
      stayEnd !== null &&
      stored !== null &&
      stop.event.viaStayMinutes != null &&
      mode === 'DRIVE' &&
      !isSamePlace(from.point, stayEnd.point) &&
      !isSamePlace(to.point, stayEnd.point)
        ? stayEnd
        : null;
    const arriveMs = getEventArriveByMs(trip, stop.event) ?? stop.startMs;
    const previousEnd =
      previous === null
        ? null
        : getCountedEndMs({
            startMs: previous.startMs,
            endMs: previous.endMs,
            eventType: previous.event.eventType,
          });
    return [
      {
        key: `${fromEventId}>${stop.event.id}`,
        fromEventId,
        from,
        to,
        fromEvent: previous?.event ?? null,
        toEvent: stop.event,
        km,
        mode,
        isChosen: stored !== null,
        typedMinutes: stored?.typedMinutes ?? null,
        booking:
          previous === null
            ? null
            : findLegBooking(
                trip,
                travelInfos,
                stored,
                previous.event.id,
                stop.event.id,
              ),
        viaStay,
        viaStayMinutes:
          viaStay === null ? null : (stop.event.viaStayMinutes ?? null),
        departAt: previousEnd,
        gapMinutes:
          previousEnd === null
            ? null
            : Math.round((arriveMs - previousEnd) / MINUTE_MS),
        driveAvoid: toDriveAvoid(trip.routeSettings ?? null),
      },
    ];
  });
}

/** The two stops a booking fits between: side by side on its departure day (or its arrival day), the first over by departure, the second starting at or after arrival; `null` when no pair's times fit. */
export function findBookingStops(
  trip: TripSpace,
  events: TimelineEvent[],
  info: TravelInfo,
): { fromEventId: string; toEventId: string } | null {
  const booked = readBookedLeg(trip, info);
  const { departMs, arriveMs } = booked;
  if (departMs === null || arriveMs === null) return null;
  const days = [
    info.legs[0]?.departDayIndex,
    info.legs[info.legs.length - 1]?.arriveDayIndex,
  ].filter(
    (day, index, all): day is number =>
      day != null && all.indexOf(day) === index,
  );
  return (
    days
      .flatMap((day) =>
        getDayLegs({ trip, events, stays: [], dayIndex: day }).flatMap(
          (leg) => {
            const from = leg.fromEvent;
            const fromTime = from === null ? null : getEventTime(trip, from);
            return from !== null &&
              fromTime?.startMs != null &&
              getCountedEndMs({
                startMs: fromTime.startMs,
                endMs: fromTime.endMs,
                eventType: from.eventType,
              }) <= departMs &&
              (getEventTime(trip, leg.toEvent).startMs ?? -Infinity) >= arriveMs
              ? [{ fromEventId: from.id, toEventId: leg.toEvent.id }]
              : [];
          },
        ),
      )
      .at(0) ?? null
  );
}

/** The night's stay when a drive here could stop there first: it is neither where the leg starts nor where it ends. */
export function getViaStayOption({
  trip,
  stays,
  dayIndex,
  leg,
}: {
  trip: TripSpace;
  stays: Stay[];
  dayIndex: number;
  leg: DayLeg;
}): LegEnd | null {
  const nightStay = getNightStay(stays, dayIndex, trip);
  const stayEnd = nightStay === null ? null : toStayEnd(nightStay);
  return stayEnd !== null &&
    !isSamePlace(leg.from.point, stayEnd.point) &&
    !isSamePlace(leg.to.point, stayEnd.point)
    ? stayEnd
    : null;
}

const toFixedCoordinate = (value: number) => value.toFixed(5);

const toPointKey = (point: LegPoint) =>
  `${toFixedCoordinate(point.latitude)},${toFixedCoordinate(point.longitude)}`;

/** What the trip's settings change about a drive, so a changed setting asks again. */
export const toDriveAvoid = (settings: RouteSettings | null) =>
  `t${settings?.avoidTolls ? 1 : 0}h${settings?.avoidHighways ? 1 : 0}`;

export function getLookupKey(
  mode: RouteMode,
  from: LegPoint,
  to: LegPoint,
  departAt: number | null,
  driveAvoid: string,
) {
  const when =
    mode === 'TRANSIT' && departAt !== null
      ? String(Math.round(departAt / TRANSIT_ROUND_MS))
      : mode === 'DRIVE'
        ? driveAvoid
        : '';
  return `${mode}|${toPointKey(from)}>${toPointKey(to)}|${when}`;
}

const toLookup = (
  mode: RouteMode,
  from: LegPoint,
  to: LegPoint,
  departAt: number | null,
  driveAvoid: string,
): RouteLookup => ({
  key: getLookupKey(mode, from, to, departAt, driveAvoid),
  mode,
  from,
  to,
  departAt: mode === 'TRANSIT' ? departAt : null,
});

/** What to ask Google for a leg in a mode: nothing for a typed time, an estimated short walk, a boat or a flight. */
export function getLegLookups(
  leg: DayLeg,
  mode: LegMode = leg.mode,
): RouteLookup[] {
  const routeMode = toRouteMode(mode);
  if (routeMode === null) return [];
  if (mode === leg.mode && leg.typedMinutes !== null) return [];
  if (mode === 'WALK' && isEstimatedWalk(leg.km)) return [];
  const direct = toLookup(
    routeMode,
    leg.from.point,
    leg.to.point,
    leg.departAt,
    leg.driveAvoid,
  );
  return leg.viaStay !== null && mode === 'DRIVE'
    ? [
        direct,
        toLookup(
          routeMode,
          leg.from.point,
          leg.viaStay.point,
          leg.departAt,
          leg.driveAvoid,
        ),
        toLookup(
          routeMode,
          leg.viaStay.point,
          leg.to.point,
          leg.departAt,
          leg.driveAvoid,
        ),
      ]
    : [direct];
}

export function getLegMinutes(
  leg: DayLeg,
  answers: Record<string, RouteAnswer>,
  mode: LegMode = leg.mode,
): { minutes: number | null; source: LegMinutesSource | null } {
  if (mode === leg.mode && leg.typedMinutes !== null)
    return { minutes: leg.typedMinutes, source: 'TYPED' };
  if (mode === leg.mode && leg.booking?.minutes != null)
    return { minutes: leg.booking.minutes, source: 'BOOKING' };
  const routeMode = toRouteMode(mode);
  if (routeMode === null) return { minutes: null, source: null };
  if (mode === 'WALK' && isEstimatedWalk(leg.km))
    return { minutes: estimateWalkMinutes(leg.km), source: 'ESTIMATE' };
  const read = (from: LegPoint, to: LegPoint) =>
    answers[getLookupKey(routeMode, from, to, leg.departAt, leg.driveAvoid)]
      ?.minutes ?? null;
  if (leg.viaStay !== null && mode === 'DRIVE') {
    const first = read(leg.from.point, leg.viaStay.point);
    const second = read(leg.viaStay.point, leg.to.point);
    return first === null || second === null
      ? { minutes: null, source: null }
      : {
          minutes: first + second + (leg.viaStayMinutes ?? 0),
          source: 'ROUTES',
        };
  }
  const minutes = read(leg.from.point, leg.to.point);
  return { minutes, source: minutes === null ? null : 'ROUTES' };
}

export function formatLegMinutes(minutes: number) {
  const total = Math.max(1, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return [hours > 0 ? `${hours} h` : null, rest > 0 ? `${rest} min` : null]
    .filter((part) => part !== null)
    .join(' ');
}

const LEG_WORDS: Record<LegMode, (time: string) => string> = {
  WALK: (time) => `${time} walk`,
  DRIVE: (time) => `${time} drive`,
  BIKE: (time) => `${time} bike`,
  SCOOTER: (time) => `${time} scooter`,
  TRANSIT: (time) => `${time} by transit`,
  BOAT: (time) => `${time} boat`,
  FLIGHT: (time) => `${time} flight`,
};

const LEG_WITHOUT_MINUTES: Partial<Record<LegMode, string>> = {
  BOAT: 'Add the boat',
  FLIGHT: 'Add the flight',
  TRANSIT: 'Transit',
};

export const formatLegLabel = (
  mode: LegMode,
  minutes: number | null,
  canBook = true,
) => {
  if (minutes !== null) return LEG_WORDS[mode](formatLegMinutes(minutes));
  if (!canBook && (mode === 'BOAT' || mode === 'FLIGHT')) return null;
  return LEG_WITHOUT_MINUTES[mode] ?? null;
};

/** A leg as it reads inside a sentence: "a 25 min drive", "25 min by transit". */
export const formatLegPhrase = (mode: LegMode, minutes: number) => {
  const label = LEG_WORDS[mode](formatLegMinutes(minutes));
  return mode === 'TRANSIT'
    ? label
    : `${/^(8\d?|11|18)\b/.test(label) ? 'an' : 'a'} ${label}`;
};

const getRegion = (locale: string) => {
  try {
    return new Intl.Locale(locale).maximize().region ?? null;
  } catch {
    return null;
  }
};

export function formatLegDistance(
  km: number,
  locale: string = typeof navigator === 'undefined'
    ? 'en-US'
    : navigator.language,
) {
  const region = getRegion(locale);
  const isMiles = region !== null && MILE_REGIONS.includes(region);
  const value = isMiles ? km / KM_PER_MILE : km;
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${isMiles ? 'mi' : 'km'}`;
}

export const isTightLeg = (minutes: number | null, gapMinutes: number | null) =>
  minutes !== null && gapMinutes !== null && minutes > gapMinutes;
