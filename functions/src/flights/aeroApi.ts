import { fetchCapped } from '../imageSearch/fetchCapped.js';
import { ProviderFailure } from '../imageSearch/types.js';
import {
  FlightFailure,
  type FlightAirport,
  type FlightEndpoint,
  type FlightProvider,
  type FlightQuery,
  type FlightStatusWord,
  type FoundFlight,
} from './flightProvider.js';

const BASE_URL = 'https://aeroapi.flightaware.com/aeroapi';
const TIMEOUT_MS = 6_000;
const MAX_BODY_BYTES = 512 * 1024;
const MAX_FLIGHTS = 6;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const LIVE_COST_MILLS = 5;
const SCHEDULE_COST_MILLS = 20;
const DELAYED_MINUTES = 15;

type Row = Record<string, unknown>;

const text = (value: unknown) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

const time = (value: unknown) => {
  const parsed = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
};

const minutes = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.round(value / 60)
    : null;

const airport = (value: unknown): FlightAirport | null => {
  if (!value || typeof value !== 'object') return null;
  const row = value as Row;
  return {
    iata: text(row.code_iata),
    name: text(row.name),
    city: text(row.city),
    zone: text(row.timezone),
  };
};

const toStatus = (flight: {
  cancelled: boolean;
  diverted: boolean;
  actualArriveAt: number | null;
  actualOn: number | null;
  actualDepartAt: number | null;
  actualOff: number | null;
  departDelayMinutes: number | null;
  arriveDelayMinutes: number | null;
}): FlightStatusWord => {
  if (flight.cancelled) return 'CANCELLED';
  if (flight.diverted) return 'DIVERTED';
  if (flight.actualArriveAt !== null || flight.actualOn !== null) {
    return 'LANDED';
  }
  if (flight.actualDepartAt !== null || flight.actualOff !== null) {
    return 'DEPARTED';
  }
  return (flight.departDelayMinutes ?? 0) >= DELAYED_MINUTES ||
    (flight.arriveDelayMinutes ?? 0) >= DELAYED_MINUTES
    ? 'DELAYED'
    : 'SCHEDULED';
};

const operating = (query: FlightQuery, ident: unknown) => {
  const found = text(ident);
  return found !== null && found !== query.airlineIata + query.flightNumber
    ? found
    : null;
};

const fromLive = (query: FlightQuery, row: Row): FoundFlight => {
  const departDelayMinutes = minutes(row.departure_delay);
  const arriveDelayMinutes = minutes(row.arrival_delay);
  const actualDepartAt = time(row.actual_out);
  const actualArriveAt = time(row.actual_in);
  return {
    airlineIata: query.airlineIata,
    flightNumber: query.flightNumber,
    operatingIdent: operating(query, row.ident_iata),
    origin: airport(row.origin),
    destination: airport(row.destination),
    scheduledDepartAt: time(row.scheduled_out),
    estimatedDepartAt: time(row.estimated_out),
    actualDepartAt,
    scheduledArriveAt: time(row.scheduled_in),
    estimatedArriveAt: time(row.estimated_in),
    actualArriveAt,
    status: toStatus({
      cancelled: row.cancelled === true,
      diverted: row.diverted === true,
      actualArriveAt,
      actualOn: time(row.actual_on),
      actualDepartAt,
      actualOff: time(row.actual_off),
      departDelayMinutes,
      arriveDelayMinutes,
    }),
    departDelayMinutes,
    arriveDelayMinutes,
  };
};

const scheduleAirport = (iata: unknown): FlightAirport | null => {
  const code = text(iata);
  return code === null
    ? null
    : { iata: code, name: null, city: null, zone: null };
};

const fromSchedule = (query: FlightQuery, row: Row): FoundFlight => ({
  airlineIata: query.airlineIata,
  flightNumber: query.flightNumber,
  operatingIdent: operating(query, row.actual_ident_iata),
  origin: scheduleAirport(row.origin_iata),
  destination: scheduleAirport(row.destination_iata),
  scheduledDepartAt: time(row.scheduled_out),
  estimatedDepartAt: null,
  actualDepartAt: null,
  scheduledArriveAt: time(row.scheduled_in),
  estimatedArriveAt: null,
  actualArriveAt: null,
  status: 'SCHEDULED',
  departDelayMinutes: null,
  arriveDelayMinutes: null,
});

const toIso = (epoch: number) =>
  new Date(epoch).toISOString().replace(/\.\d{3}Z$/, 'Z');

const toUrl = (query: FlightQuery, endpoint: FlightEndpoint) =>
  endpoint === 'LIVE'
    ? `${BASE_URL}/flights/${encodeURIComponent(query.airlineIata + query.flightNumber)}?ident_type=designator&start=${encodeURIComponent(toIso(query.windowStart))}&end=${encodeURIComponent(toIso(query.windowEnd))}&max_pages=1`
    : `${BASE_URL}/schedules/${encodeURIComponent(toIso(query.windowStart))}/${encodeURIComponent(toIso(query.windowEnd))}?airline=${encodeURIComponent(query.airlineIata)}&flight_number=${encodeURIComponent(query.flightNumber)}&max_pages=1`;

const toRows = (body: unknown, key: 'flights' | 'scheduled'): Row[] => {
  const rows = (body as Row | null)?.[key];
  return Array.isArray(rows)
    ? rows.filter((row): row is Row => !!row && typeof row === 'object')
    : [];
};

const parseBody = (source: string, status: number): unknown => {
  try {
    return JSON.parse(source);
  } catch {
    throw new FlightFailure(status, 'UNREADABLE');
  }
};

export const aeroApiProvider: FlightProvider = {
  planQuery: (windowStart, windowEnd, now) => {
    if (
      windowStart >= now - 10 * DAY_MS + 5 * MINUTE_MS &&
      windowEnd <= now + 48 * HOUR_MS - 5 * MINUTE_MS
    ) {
      return { endpoint: 'LIVE', costMills: LIVE_COST_MILLS };
    }
    return windowStart >= now - 90 * DAY_MS &&
      windowEnd <= now + 365 * DAY_MS &&
      windowEnd - windowStart <= 21 * DAY_MS
      ? { endpoint: 'SCHEDULE', costMills: SCHEDULE_COST_MILLS }
      : null;
  },

  findFlights: async (query, endpoint, apiKey, signal) => {
    const response = await fetchCapped({
      fetch: (url, init) => fetch(url, init),
      url: toUrl(query, endpoint),
      init: {
        headers: { 'x-apikey': apiKey, Accept: 'application/json' },
        redirect: 'error',
      },
      signal,
      maxBytes: MAX_BODY_BYTES,
      timeoutMs: TIMEOUT_MS,
    }).catch((error: unknown) => {
      throw new FlightFailure(
        0,
        error instanceof ProviderFailure && error.reason === 'timeout'
          ? 'TIMEOUT'
          : 'NETWORK',
      );
    });
    if (response.status < 200 || response.status >= 300) {
      throw new FlightFailure(response.status, 'REFUSED');
    }
    const body = parseBody(response.text, response.status);
    return endpoint === 'LIVE'
      ? toRows(body, 'flights')
          .slice(0, MAX_FLIGHTS)
          .map((row) => fromLive(query, row))
      : toRows(body, 'scheduled')
          .slice(0, MAX_FLIGHTS)
          .map((row) => fromSchedule(query, row));
  },
};
