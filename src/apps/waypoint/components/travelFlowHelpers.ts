import type { AirportOption } from '@/lib/airports/airportsQueries';
import type {
  FlightAirport,
  FoundFlight,
  TravelEnd,
  TravelFlight,
  TravelLeg,
  TripSpace,
} from '@apps/waypoint/types';
import {
  toFlightEnd,
  toLocalDateTime,
  toTripDayIndex,
} from '@apps/waypoint/utils/flightStatus';

export interface FoundLeg {
  key: string;
  flight: FoundFlight;
  leg: Pick<
    TravelLeg,
    | 'from'
    | 'to'
    | 'departDayIndex'
    | 'departTime'
    | 'departZone'
    | 'arriveDayIndex'
    | 'arriveTime'
    | 'arriveZone'
  >;
}

const FLIGHT_RE = /^([A-Z][A-Z0-9]|[A-Z0-9][A-Z])\s*(\d{1,4})$/;
const AIRPORT_RE = /^[A-Z]{3}$/;
const WEEKDAY_FORMAT = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});

export const getWeekday = (trip: TripSpace, dayIndex: number) => {
  const date = new Date(trip.startDate + dayIndex * 86_400_000);
  return `${WEEKDAY_FORMAT.format(date)} ${date.getUTCDate()}`;
};

export const parseFlight = (text: string): TravelFlight | null => {
  const match = FLIGHT_RE.exec(text.trim().toUpperCase());
  return match === null
    ? null
    : {
        airlineIata: match[1],
        flightNumber: match[2],
        flightKey: match[1] + match[2],
      };
};

export const toEnd = (text: string): TravelEnd | null => {
  const label = text.trim();
  return label === ''
    ? null
    : {
        label,
        code: AIRPORT_RE.test(label) ? label : null,
        placeId: null,
        latitude: null,
        longitude: null,
      };
};

export const toNoBreak = (text: string) => text.replace(/ /g, '\u00a0');

export const fromEnd = (end: TravelEnd | null) => end?.code ?? end?.label ?? '';

export const toFlightText = (flight: TravelFlight | null) =>
  flight === null ? '' : `${flight.airlineIata} ${flight.flightNumber}`;

/** A found flight as trip-relative legs: each end's day and clock in its airport's zone, `null` where that is the trip's own. */
export function toFoundLeg(
  trip: TripSpace,
  key: string,
  flight: FoundFlight,
): FoundLeg | null {
  const departZone = flight.origin?.zone ?? null;
  const arriveZone = flight.destination?.zone ?? null;
  if (
    flight.scheduledDepartAt === null ||
    flight.scheduledArriveAt === null ||
    departZone === null ||
    arriveZone === null
  ) {
    return null;
  }
  const depart = toLocalDateTime(flight.scheduledDepartAt, departZone);
  const arrive = toLocalDateTime(flight.scheduledArriveAt, arriveZone);
  const ownZone = (zone: string) => (zone === trip.timezone ? null : zone);
  return {
    key,
    flight,
    leg: {
      from: toFlightEnd(flight.origin),
      to: toFlightEnd(flight.destination),
      departDayIndex: toTripDayIndex(trip.startDate, depart.date),
      departTime: depart.time,
      departZone: ownZone(departZone),
      arriveDayIndex: toTripDayIndex(trip.startDate, arrive.date),
      arriveTime: arrive.time,
      arriveZone: ownZone(arriveZone),
    },
  };
}

export const withAirportList =
  (airports: readonly AirportOption[]) =>
  (airport: FlightAirport | null): FlightAirport | null => {
    if (airport === null) return null;
    const known = airports.find((each) => each.iataCode === airport.iata);
    return {
      ...airport,
      city: airport.city ?? known?.city ?? null,
      name: airport.name ?? known?.name ?? null,
      zone: airport.zone ?? known?.timezone ?? null,
    };
  };
