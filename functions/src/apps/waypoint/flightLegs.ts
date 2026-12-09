import type { DocumentData } from 'firebase-admin/firestore';

import { zonedDateTimeToEpoch } from '../../notifications/zonedTime.js';

const DAY_MS = 86_400_000;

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
  typeof value === 'number' && Number.isInteger(value) ? value : null;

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
    const airlineIata = asText(flight?.airlineIata);
    const flightNumber = asText(flight?.flightNumber);
    const departIndex = asIndex(leg.departDayIndex);
    const arriveIndex = asIndex(leg.arriveDayIndex);
    const hasDepart = departIndex !== null && asText(leg.departTime) !== null;
    const hasArrive = arriveIndex !== null && asText(leg.arriveTime) !== null;
    const dayIndex = departIndex ?? arriveIndex;
    if (
      leg.kind !== 'FLIGHT' ||
      flightKey === null ||
      !/^[A-Za-z0-9]+$/.test(flightKey) ||
      airlineIata === null ||
      flightNumber === null ||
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
        airlineIata,
        flightNumber,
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
