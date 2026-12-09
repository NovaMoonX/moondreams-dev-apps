export interface FlightQuery {
  airlineIata: string;
  flightNumber: string;
  /** The local departure day (the arrival day for a leg that only has that), `YYYY-MM-DD`. */
  date: string;
  windowStart: number;
  windowEnd: number;
}

export interface FlightAirport {
  iata: string | null;
  name: string | null;
  city: string | null;
  zone: string | null;
}

export type FlightStatusWord =
  'SCHEDULED' | 'DELAYED' | 'DEPARTED' | 'LANDED' | 'CANCELLED' | 'DIVERTED';

export interface FoundFlight {
  airlineIata: string;
  flightNumber: string;
  operatingIdent: string | null;
  origin: FlightAirport | null;
  destination: FlightAirport | null;
  scheduledDepartAt: number | null;
  estimatedDepartAt: number | null;
  actualDepartAt: number | null;
  scheduledArriveAt: number | null;
  estimatedArriveAt: number | null;
  actualArriveAt: number | null;
  status: FlightStatusWord | null;
  departDelayMinutes: number | null;
  arriveDelayMinutes: number | null;
}

/** LIVE reads flights near today; SCHEDULE reads published timetables further out. */
export type FlightEndpoint = 'LIVE' | 'SCHEDULE';

export interface FlightProvider {
  /** The endpoint that can answer for the window and what one call costs in mills (tenths of a cent), or null when none can. */
  planQuery: (
    windowStart: number,
    windowEnd: number,
    now: number,
  ) => { endpoint: FlightEndpoint; costMills: number } | null;
  findFlights: (
    query: FlightQuery,
    endpoint: FlightEndpoint,
    apiKey: string,
    signal: AbortSignal,
  ) => Promise<FoundFlight[]>;
}

export type FlightFailureKind =
  'REFUSED' | 'NETWORK' | 'TIMEOUT' | 'UNREADABLE';

/** Why a lookup failed: `status` is the HTTP status, 0 when no answer came back. Never carries an address or a key. */
export class FlightFailure extends Error {
  constructor(
    readonly status: number,
    readonly kind: FlightFailureKind,
  ) {
    super(`${kind}_${status}`);
    this.name = 'FlightFailure';
  }
}

/** True when the vendor refused the call or it never left, so the budget reserved for it goes back; a timeout or unreadable answer may still have been counted. */
export const wasFlightCallRefused = (error: unknown) =>
  error instanceof FlightFailure &&
  (error.kind === 'REFUSED' || error.kind === 'NETWORK');

/** Most flights one lookup hands back. */
export const MAX_FLIGHTS = 6;

/** Cleans an airline code and flight number the way every lookup reads them; null when either is unusable. */
export function readFlightIdent(
  airline: unknown,
  number: unknown,
): { airlineIata: string; flightNumber: string } | null {
  const airlineIata =
    typeof airline === 'string' ? airline.trim().toUpperCase() : '';
  const digits = typeof number === 'string' ? number.trim() : '';
  return /^[A-Z0-9]{2}$/.test(airlineIata) &&
    /[A-Z]/.test(airlineIata) &&
    /^\d{1,4}$/.test(digits)
    ? { airlineIata, flightNumber: String(Number(digits)) }
    : null;
}
