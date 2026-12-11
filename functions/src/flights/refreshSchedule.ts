import type { FlightStatusWord, FoundFlight } from './flightProvider.js';

export const MAX_FLIGHT_CHECKS = 40;

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const FINISHED: (FlightStatusWord | null)[] = [
  'LANDED',
  'CANCELLED',
  'DIVERTED',
];

interface NextCheckInput {
  departAt: number | null;
  arriveAt: number | null;
  checks: number;
  status: FlightStatusWord | null;
  now: number;
}

const getNextTime = (anchor: number, checks: number, now: number) => {
  if (now < anchor - 3 * HOUR_MS) {
    return checks === 0
      ? Math.max(now, anchor - 24 * HOUR_MS)
      : anchor - 3 * HOUR_MS;
  }
  return now + (now < anchor ? 30 * MINUTE_MS : HOUR_MS);
};

/** When a flight should next be looked up: a day ahead, every 30 minutes from three hours before departure, hourly once it is in the air, until three hours after it lands; null when nothing more is worth asking. */
export function getNextFlightCheckAt({
  departAt,
  arriveAt,
  checks,
  status,
  now,
}: NextCheckInput): number | null {
  if (
    checks >= MAX_FLIGHT_CHECKS ||
    FINISHED.includes(status) ||
    (departAt === null && arriveAt === null)
  ) {
    return null;
  }
  const anchor = departAt ?? (arriveAt as number) - 3 * HOUR_MS;
  const end = (arriveAt ?? anchor + 18 * HOUR_MS) + 3 * HOUR_MS;
  const next = getNextTime(anchor, checks, now);
  return next > end ? null : next;
}

const distance = (found: number | null, wanted: number | null) =>
  found === null || wanted === null ? null : Math.abs(found - wanted);

/** The flight whose scheduled departure is closest to `departAt`, else whose arrival is closest to `arriveAt`. */
export function pickClosestFlight(
  flights: FoundFlight[],
  departAt: number | null,
  arriveAt: number | null,
): FoundFlight | null {
  const rank = (flight: FoundFlight) =>
    distance(flight.scheduledDepartAt, departAt) ??
    distance(flight.scheduledArriveAt, arriveAt) ??
    Number.MAX_SAFE_INTEGER;
  return flights.reduce<FoundFlight | null>(
    (best, flight) =>
      best === null || rank(flight) < rank(best) ? flight : best,
    null,
  );
}
