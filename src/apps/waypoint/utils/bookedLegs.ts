import { formatClockTime } from '@/utils/formatUtils';
import { formatTimezoneAbbreviation } from '@/utils/timezoneUtils';
import type {
  LegMode,
  StoredLeg,
  TravelInfo,
  TravelLeg,
  TripSpace,
} from '@apps/waypoint/types';
import type { FitBooking } from '@apps/waypoint/utils/timeFit';
import { toTripMoment } from '@apps/waypoint/utils/tripTime';

const MINUTE_MS = 60_000;

/** A flight or boat booked between two stops, with its times worked out as instants. */
export interface BookedLeg {
  info: TravelInfo;
  mode: Extract<LegMode, 'FLIGHT' | 'BOAT'>;
  departMs: number | null;
  arriveMs: number | null;
  /** Departure to arrival; `null` when either time is missing or the booking runs backwards. */
  minutes: number | null;
}

export const getBookedMode = (info: Pick<TravelInfo, 'way'>) =>
  info.way === 'BOAT' ? 'BOAT' : 'FLIGHT';

const getEnds = (info: TravelInfo) => ({
  first: info.legs[0] ?? null,
  last: info.legs[info.legs.length - 1] ?? null,
});

const toMoment = (
  trip: TripSpace,
  dayIndex: number | null,
  time: string | null,
  zone: string | null,
) =>
  dayIndex === null || time === null
    ? null
    : toTripMoment(trip, dayIndex, time, zone);

/** A booking's departure and arrival as instants, through each end's own zone. */
export function readBookedLeg(trip: TripSpace, info: TravelInfo): BookedLeg {
  const { first, last } = getEnds(info);
  const departMs =
    first === null
      ? null
      : toMoment(
          trip,
          first.departDayIndex,
          first.departTime,
          first.departZone,
        );
  const arriveMs =
    last === null
      ? null
      : toMoment(trip, last.arriveDayIndex, last.arriveTime, last.arriveZone);
  const minutes =
    departMs === null || arriveMs === null || arriveMs <= departMs
      ? null
      : Math.round((arriveMs - departMs) / MINUTE_MS);
  return { info, mode: getBookedMode(info), departMs, arriveMs, minutes };
}

export const isBookingBetween = (
  info: TravelInfo,
  fromEventId: string,
  toEventId: string,
) =>
  info.direction === 'BETWEEN' &&
  info.betweenStops?.fromEventId === fromEventId &&
  info.betweenStops.toEventId === toEventId;

/** The booking a leg rides: the journey its stored leg names, while it still sits between exactly these two stops. */
export function findLegBooking(
  trip: TripSpace,
  infos: readonly TravelInfo[],
  stored: StoredLeg | null,
  fromEventId: string,
  toEventId: string,
): BookedLeg | null {
  if (stored?.travelInfoId == null) return null;
  const info = infos.find((each) => each.id === stored.travelInfoId);
  return info !== undefined &&
    isBookingBetween(info, fromEventId, toEventId) &&
    stored.mode === getBookedMode(info)
    ? readBookedLeg(trip, info)
    : null;
}

const clockOf = (
  trip: TripSpace,
  time: string | null,
  zone: string | null,
  at: number | null,
) => {
  if (time === null) return null;
  const clock = formatClockTime(time).replace(' ', ' ');
  return zone !== null && zone !== trip.timezone && at !== null
    ? `${clock} ${formatTimezoneAbbreviation(zone, at)}`
    : clock;
};

/** "7:05 → 8:20 PM" (the first meridiem dropped when both share one), or null when no time is set. */
export function formatBookedTimes(trip: TripSpace, booked: BookedLeg) {
  const { first, last } = getEnds(booked.info);
  const depart = clockOf(
    trip,
    first?.departTime ?? null,
    first?.departZone ?? null,
    booked.departMs,
  );
  const arrive = clockOf(
    trip,
    last?.arriveTime ?? null,
    last?.arriveZone ?? null,
    booked.arriveMs,
  );
  if (depart === null && arrive === null) return null;
  if (depart === null) return `Gets in ${arrive}`;
  if (arrive === null) return `Leaves ${depart}`;
  const meridiem = (clock: string) => /\s(AM|PM)$/.exec(clock)?.[1] ?? null;
  const isShared =
    meridiem(depart) !== null && meridiem(depart) === meridiem(arrive);
  return `${isShared ? depart.replace(/\s(AM|PM)$/, '') : depart} → ${arrive}`;
}

/** "Flight AS 2140", or the boat line's name ("Washington State Ferries", else "Boat"). */
export function formatBookedName(info: TravelInfo) {
  const { first } = getEnds(info);
  if (getBookedMode(info) === 'BOAT') return first?.operator ?? 'Boat';
  const flight = first?.flight ?? null;
  return flight === null
    ? 'Flight'
    : `Flight ${flight.airlineIata} ${flight.flightNumber}`;
}

/** "Flight AS 2140 · 7:05 → 8:20 PM · 3 going". */
export function formatBookedLine(trip: TripSpace, booked: BookedLeg) {
  return [
    formatBookedName(booked.info),
    formatBookedTimes(trip, booked),
    `${booked.info.travellerIds.length} going`,
  ]
    .filter((part): part is string => part !== null)
    .join(' · ');
}

export const getBookedFlightLeg = (info: TravelInfo): TravelLeg | null =>
  getBookedMode(info) === 'FLIGHT' ? getEnds(info).first : null;

/** A booking as the time-fit checks read it, between the stops it is attached to. */
export function toFitBooking(
  trip: TripSpace,
  booked: BookedLeg,
  fromId: string,
  toId: string,
): FitBooking {
  const { first, last } = getEnds(booked.info);
  return {
    fromId,
    toId,
    mode: booked.mode,
    departMs: booked.departMs,
    arriveMs: booked.arriveMs,
    departLabel: clockOf(
      trip,
      first?.departTime ?? null,
      first?.departZone ?? null,
      booked.departMs,
    ),
    arriveLabel: clockOf(
      trip,
      last?.arriveTime ?? null,
      last?.arriveZone ?? null,
      booked.arriveMs,
    ),
  };
}
