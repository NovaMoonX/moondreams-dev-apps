import type { DocumentData } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';

import { readFlightIdent } from '../../flights/flightProvider.js';
import { zonedDateTimeToEpoch } from '../../notifications/zonedTime.js';

const DAY_MS = 86_400_000;
const MAX_TRIP_FLIGHTS = 20;
const loggedCap = new Set<string>();

export interface FlightLeg {
  id: string;
  flightKey: string;
  airlineIata: string;
  flightNumber: string;
  date: string;
  legDepartAt: number | null;
  legArriveAt: number | null;
}

const asText = (value: unknown) =>
  typeof value === 'string' && value !== '' ? value : null;

const asIndex = (value: unknown) =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= -1 &&
  value <= 400
    ? value
    : null;

/** The flight legs of one journey that can be tracked, keyed `{flightKey}_{day}` where the day is the leg's departure day, else its arrival day. */
export function getFlightLegs(
  trip: DocumentData,
  travel: DocumentData,
): FlightLeg[] {
  const startDate = trip.startDate;
  if (typeof startDate !== 'number' || !Array.isArray(travel.legs)) return [];
  const tripZone = asText(trip.timezone);
  const toDay = (index: number) =>
    new Date(startDate + index * DAY_MS).toISOString().slice(0, 10);
  const toEpoch = (day: string, time: unknown, zone: unknown) => {
    const zoneName = asText(zone) ?? tripZone;
    const clock = asText(time);
    return zoneName !== null && clock !== null && /^\d{2}:\d{2}$/.test(clock)
      ? zonedDateTimeToEpoch(day, clock, zoneName)
      : null;
  };

  return (travel.legs as unknown[]).flatMap((value) => {
    const leg = (value ?? {}) as DocumentData;
    const flight = (leg.flight ?? null) as DocumentData | null;
    const flightKey = asText(flight?.flightKey);
    const ident = readFlightIdent(flight?.airlineIata, flight?.flightNumber);
    const departIndex = asIndex(leg.departDayIndex);
    const arriveIndex = asIndex(leg.arriveDayIndex);
    const hasDepart = departIndex !== null && asText(leg.departTime) !== null;
    const hasArrive = arriveIndex !== null && asText(leg.arriveTime) !== null;
    const dayIndex = departIndex ?? arriveIndex;
    if (
      leg.kind !== 'FLIGHT' ||
      flightKey === null ||
      !/^[A-Za-z0-9]+$/.test(flightKey) ||
      ident === null ||
      dayIndex === null ||
      (!hasDepart && !hasArrive)
    ) {
      return [];
    }
    const date = toDay(dayIndex);
    return [
      {
        id: `${flightKey}_${date}`,
        flightKey,
        airlineIata: ident.airlineIata,
        flightNumber: ident.flightNumber,
        date,
        legDepartAt: hasDepart
          ? toEpoch(toDay(departIndex), leg.departTime, leg.departZone)
          : null,
        legArriveAt: hasArrive
          ? toEpoch(toDay(arriveIndex), leg.arriveTime, leg.arriveZone)
          : null,
      },
    ];
  });
}

/** Every trackable leg across a trip's journeys, one per document and at most 20, earliest days first. */
export function getTripFlightLegs(
  trip: DocumentData,
  travels: DocumentData[],
): FlightLeg[] {
  const unique = travels
    .flatMap((travel) => getFlightLegs(trip, travel))
    .filter(
      (leg, index, all) =>
        all.findIndex((other) => other.id === leg.id) === index,
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  if (unique.length > MAX_TRIP_FLIGHTS && !loggedCap.has('cap')) {
    loggedCap.add('cap');
    logger.warn('waypoint.flights.tripCapReached', { count: unique.length });
  }
  return unique.slice(0, MAX_TRIP_FLIGHTS);
}
