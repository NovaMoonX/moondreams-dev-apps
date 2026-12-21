import { queryOptions } from '@tanstack/react-query';
import { httpsCallable } from 'firebase/functions';

import { clearFallback, reportFallback } from '@/lib/fallbacks/fallbacks';
import { functions } from '@/lib/firebase/config';
import type { OpeningPeriod } from '@apps/waypoint/types';

const FALLBACK_KEY = 'waypoint-place-details';

type PlaceDetailsSkip = 'NO_KEY' | 'MONTH_CAP' | 'PERSON_CAP' | 'FAILED';

interface PlaceDetailsResponse {
  website: string | null;
  periods: OpeningPeriod[];
  skipped: PlaceDetailsSkip | null;
}

export interface PlaceDetailsAnswer {
  website: string | null;
  periods: OpeningPeriod[];
}

const SKIP_REASONS: Record<PlaceDetailsSkip, string> = {
  NO_KEY: 'No Google Maps server key is set',
  MONTH_CAP: 'This month’s place lookups are used up',
  PERSON_CAP: 'Today’s place lookups for this person are used up',
  FAILED: 'The server answered FAILED',
};

const answers = new Map<string, PlaceDetailsAnswer>();

/** A picked place's website and weekly hours from Google Maps, or `null` when the lookup is off, used up or failed. */
export async function askPlaceDetails(
  tripId: string,
  placeId: string,
): Promise<PlaceDetailsAnswer | null> {
  const known = answers.get(placeId);
  if (known) return known;
  const call = httpsCallable<
    { tripId: string; placeId: string },
    PlaceDetailsResponse
  >(functions, 'getWaypointPlaceDetails');
  const outcome = await call({ tripId, placeId }).then(
    ({ data }) => ({ data, error: null }),
    (error: unknown) => ({
      data: null,
      error: error instanceof Error ? error.message : String(error),
    }),
  );
  if (outcome.data !== null && outcome.data.skipped === null) {
    clearFallback(FALLBACK_KEY);
    const answer = { website: outcome.data.website, periods: outcome.data.periods };
    answers.set(placeId, answer);
    return answer;
  }
  reportFallback({
    key: FALLBACK_KEY,
    feature: 'Place details',
    wanted: 'The picked place’s hours and website from Google Maps',
    used: 'What was typed',
    reason: outcome.data?.skipped
      ? SKIP_REASONS[outcome.data.skipped]
      : 'The place lookup failed',
    cause: {
      stage: 'getWaypointPlaceDetails',
      detail: outcome.error ?? outcome.data?.skipped ?? 'unknown',
    },
    facts: [`Place ${placeId}`],
  });
  return null;
}

/** The same lookup for a saved stop whose hours were filled for another weekday. */
export function placeDetailsQueryOptions(tripId: string, placeId: string | null, isEnabled: boolean) {
  return queryOptions({
    queryKey: ['waypoint', 'placeDetails', tripId, placeId] as const,
    queryFn: () => (placeId ? askPlaceDetails(tripId, placeId) : null),
    enabled: isEnabled && placeId !== null,
    staleTime: Infinity,
    retry: false,
  });
}
