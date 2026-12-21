import { getDateTimeFormat } from '@/utils/timezoneUtils';
import type {
  FlightAirport,
  FoundFlight,
  TravelEnd,
  TravelLeg,
  TripFlightStatus,
} from '@apps/waypoint/types';

const DAY_MS = 86_400_000;
/** Below this a flight still reads as on time, as airlines count it. */
const LATE_AFTER_MINUTES = 15;

/** The trip day's calendar date, `YYYY-MM-DD`; day −1 is the day before the trip. */
export const toTripDate = (startDate: number, dayIndex: number) =>
  new Date(startDate + dayIndex * DAY_MS).toISOString().slice(0, 10);

export const toTripDayIndex = (startDate: number, date: string) =>
  Math.round((Date.parse(`${date}T00:00:00Z`) - startDate) / DAY_MS);

/** The status the server keeps for a flight leg: its departure day, else its arrival day, as the server keys it. */
export function findLegFlightStatus(
  statuses: readonly TripFlightStatus[],
  startDate: number,
  leg: TravelLeg,
) {
  const dayIndex = leg.departDayIndex ?? leg.arriveDayIndex;
  if (leg.flight === null || dayIndex === null) return null;
  const id = `${leg.flight.flightKey}_${toTripDate(startDate, dayIndex)}`;
  return statuses.find((status) => status.id === id) ?? null;
}

/** An instant as a day and a floating `HH:mm` in one zone. */
export function toLocalDateTime(epoch: number, zone: string) {
  const parts = getDateTimeFormat({
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(epoch));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((each) => each.type === type)?.value ?? '00';
  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    time: `${part('hour')}:${part('minute')}`,
  };
}

const formatClock = (epoch: number, zone: string) =>
  getDateTimeFormat({
    timeZone: zone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(epoch));

/** The flight that leaves on the asked day: the lookup reaches into the days around it, and a timetable answer carries no zones, so the airport list fills them. */
export function pickFoundFlight(
  flights: readonly FoundFlight[],
  date: string,
  zoneOf: (airport: FlightAirport | null) => string | null,
) {
  const leavesOn = (flight: FoundFlight) => {
    const zone = zoneOf(flight.origin);
    return (
      zone === null ||
      flight.scheduledDepartAt === null ||
      toLocalDateTime(flight.scheduledDepartAt, zone).date === date
    );
  };
  return (
    [...flights]
      .filter(leavesOn)
      .sort(
        (a, b) => (a.scheduledDepartAt ?? 0) - (b.scheduledDepartAt ?? 0),
      )[0] ?? null
  );
}

export const toFlightEnd = (airport: FlightAirport | null): TravelEnd | null =>
  airport === null || (airport.iata === null && airport.name === null)
    ? null
    : {
        label: airport.iata ?? airport.name ?? '',
        code: airport.iata,
        placeId: null,
        latitude: null,
        longitude: null,
      };

/** "Denver", else the airport's name or code. */
export const getAirportPlace = (airport: FlightAirport | null) =>
  airport?.city ?? airport?.name ?? airport?.iata ?? null;

/** "35 min", "1 hr 20 min". */
export function formatDelay(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

export interface FlightStatusLine {
  text: string;
  isWarning: boolean;
}

/** What the latest check says about the end of the flight the trip meets: landing on the way there, leaving on the way home. */
export function formatFlightStatus(
  status: TripFlightStatus | null,
  end: 'ARRIVE' | 'DEPART',
  zone: string,
): FlightStatusLine | null {
  if (status === null || status.checkedAt === null || status.status === null) {
    return null;
  }
  if (status.status === 'CANCELLED') return { text: 'Cancelled', isWarning: true };
  if (status.status === 'DIVERTED') return { text: 'Diverted', isWarning: true };
  if (status.status === 'LANDED') {
    return {
      text:
        status.arriveAt === null
          ? 'Landed'
          : `Landed ${formatClock(status.arriveAt, zone)}`,
      isWarning: false,
    };
  }
  if (status.status === 'DEPARTED' && end === 'DEPART') {
    return { text: 'Departed', isWarning: false };
  }
  const delay =
    end === 'ARRIVE'
      ? (status.arriveDelayMinutes ?? status.departDelayMinutes)
      : status.departDelayMinutes;
  if (delay !== null && delay >= LATE_AFTER_MINUTES) {
    const now = end === 'ARRIVE' ? status.arriveAt : status.departAt;
    return {
      text:
        now === null
          ? `${formatDelay(delay)} late`
          : `${formatDelay(delay)} late, now ${formatClock(now, zone)}`,
      isWarning: true,
    };
  }
  return {
    text: status.status === 'DEPARTED' ? 'In the air' : 'On time',
    isWarning: false,
  };
}
