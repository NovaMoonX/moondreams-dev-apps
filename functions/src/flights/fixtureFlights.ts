import { zonedDateTimeToEpoch } from '../notifications/zonedTime.js';
import { aeroApiProvider } from './aeroApi.js';
import type {
  FlightAirport,
  FlightProvider,
  FlightQuery,
  FlightStatusWord,
  FoundFlight,
} from './flightProvider.js';

const MINUTE_MS = 60_000;

const AIRPORTS: Record<string, FlightAirport> = {
  DEN: {
    iata: 'DEN',
    name: 'Denver International',
    city: 'Denver',
    zone: 'America/Denver',
  },
  SEA: {
    iata: 'SEA',
    name: 'Seattle–Tacoma International',
    city: 'Seattle',
    zone: 'America/Los_Angeles',
  },
  PHX: {
    iata: 'PHX',
    name: 'Phoenix Sky Harbor International',
    city: 'Phoenix',
    zone: 'America/Phoenix',
  },
  LAX: {
    iata: 'LAX',
    name: 'Los Angeles International',
    city: 'Los Angeles',
    zone: 'America/Los_Angeles',
  },
};

interface Canned {
  from: string;
  departTime: string;
  to: string;
  arriveTime: string;
  delayMinutes: number;
}

const CANNED: Record<string, Canned> = {
  AS612: {
    from: 'DEN',
    departTime: '13:35',
    to: 'SEA',
    arriveTime: '15:40',
    delayMinutes: 0,
  },
  AS1294: {
    from: 'SEA',
    departTime: '18:10',
    to: 'DEN',
    arriveTime: '21:35',
    delayMinutes: 0,
  },
  WN1477: {
    from: 'DEN',
    departTime: '15:05',
    to: 'PHX',
    arriveTime: '17:05',
    delayMinutes: 35,
  },
};

const OTHER: Canned = {
  from: 'SEA',
  departTime: '09:15',
  to: 'LAX',
  arriveTime: '11:50',
  delayMinutes: 0,
};

const toFlight = (query: FlightQuery, canned: Canned): FoundFlight => {
  const origin = AIRPORTS[canned.from];
  const destination = AIRPORTS[canned.to];
  const scheduledDepartAt = zonedDateTimeToEpoch(
    query.date,
    canned.departTime,
    origin.zone as string,
  );
  const scheduledArriveAt = zonedDateTimeToEpoch(
    query.date,
    canned.arriveTime,
    destination.zone as string,
  );
  const shift = canned.delayMinutes * MINUTE_MS;
  const status: FlightStatusWord =
    canned.delayMinutes > 0 ? 'DELAYED' : 'SCHEDULED';
  return {
    airlineIata: query.airlineIata,
    flightNumber: query.flightNumber,
    operatingIdent: null,
    origin,
    destination,
    scheduledDepartAt,
    estimatedDepartAt:
      canned.delayMinutes > 0 ? scheduledDepartAt + shift : null,
    actualDepartAt: null,
    scheduledArriveAt,
    estimatedArriveAt:
      canned.delayMinutes > 0 ? scheduledArriveAt + shift : null,
    actualArriveAt: null,
    status,
    departDelayMinutes: canned.delayMinutes > 0 ? canned.delayMinutes : null,
    arriveDelayMinutes: canned.delayMinutes > 0 ? canned.delayMinutes : null,
  };
};

/** Canned flights for the emulators, planned and costed like the real provider so the budget still counts. Emulators only. */
export const fixtureFlightProvider: FlightProvider = {
  planQuery: aeroApiProvider.planQuery,
  findFlights: async (query) => {
    const { flightNumber } = query;
    if (flightNumber === '0' || flightNumber.startsWith('99')) return [];
    return [toFlight(query, CANNED[query.airlineIata + flightNumber] ?? OTHER)];
  },
};
