import { httpsCallable } from 'firebase/functions';

import { clearFallback, reportFallback } from '@/lib/fallbacks/fallbacks';
import { functions } from '@/lib/firebase/config';
import type { FlightLookupResult, TravelFlight } from '@apps/waypoint/types';

const FALLBACK_KEY = 'waypoint.flightLookup';

interface FlightLookupInput {
  tripId: string;
  airlineIata: string;
  flightNumber: string;
  date: string;
}

export interface FlightLookupOutcome extends FlightLookupResult {
  /** The raw error when the call itself failed, for debug viewers. */
  failure: string | null;
}

const toDetail = (error: unknown) =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

/** Looks one flight up on its departure day; nothing is stored, and a miss or a skip leaves the person typing the times. */
export async function lookUpFlight(
  tripId: string,
  flight: TravelFlight,
  date: string,
): Promise<FlightLookupOutcome> {
  const call = httpsCallable<FlightLookupInput, FlightLookupResult>(
    functions,
    'lookupWaypointFlight',
  );
  const outcome = await call({
    tripId,
    airlineIata: flight.airlineIata,
    flightNumber: flight.flightNumber,
    date,
  }).then(
    ({ data }) => ({ ...data, failure: null }),
    (error: unknown): FlightLookupOutcome => ({
      flights: [],
      skipped: 'FAILED',
      failure: toDetail(error),
    }),
  );
  if (outcome.skipped !== 'FAILED' && outcome.skipped !== 'NO_KEY') {
    clearFallback(FALLBACK_KEY);
    return outcome;
  }
  reportFallback({
    key: FALLBACK_KEY,
    feature: 'Flight lookup',
    wanted: 'The flight’s airports and times from the airline’s schedule',
    used: 'The times the person types',
    reason:
      outcome.skipped === 'NO_KEY'
        ? 'No flight data key is set up'
        : 'The flight lookup failed',
    cause: {
      stage: 'lookupWaypointFlight',
      detail: outcome.failure ?? `skipped: ${outcome.skipped}`,
    },
    facts: [`${flight.airlineIata} ${flight.flightNumber}`, date],
  });
  return outcome;
}
