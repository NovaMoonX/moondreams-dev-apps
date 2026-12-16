import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { httpsCallable } from 'firebase/functions';

import { clearFallback, reportFallback } from '@/lib/fallbacks/fallbacks';
import { functions } from '@/lib/firebase/config';
import { waypointQueryKeys } from '@apps/waypoint/queries/tripTitleQueries';
import type {
  LegPoint,
  RouteAnswer,
  RouteLookup,
} from '@apps/waypoint/utils/legs';

const MAX_LEGS_PER_CALL = 12;
const SKIPPED_STALE_MS = 5 * 60_000;
const FALLBACK_KEY = 'waypoint-leg-routes';

export type LegRouteSkip = 'NO_KEY' | 'MONTH_CAP' | 'PERSON_CAP' | 'FAILED';

interface LegRoutesInput {
  tripId: string;
  legs: RouteLookup[];
}

interface LegRoutesResponse {
  legs: Record<string, RouteAnswer>;
  skipped: LegRouteSkip | null;
}

interface LegRoutesResult {
  answers: Record<string, RouteAnswer>;
  skipped: LegRouteSkip | null;
  unanswered: number;
}

const NO_ANSWERS: Record<string, RouteAnswer> = {};

const toDetail = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const answerKey = (key: string) =>
  [...waypointQueryKeys.all, 'legRoute', key] as const;

const chunk = <T>(list: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, index) =>
    list.slice(index * size, (index + 1) * size),
  );

const readAnswers = (queryClient: QueryClient, keys: string[]) =>
  Object.fromEntries(
    keys.flatMap((key) => {
      const answer = queryClient.getQueryData<RouteAnswer>(answerKey(key));
      return answer === undefined ? [] : [[key, answer] as const];
    }),
  );

async function askRoutes(
  queryClient: QueryClient,
  tripId: string,
  lookups: RouteLookup[],
): Promise<LegRoutesResult> {
  const call = httpsCallable<LegRoutesInput, LegRoutesResponse>(
    functions,
    'getWaypointRoutes',
  );
  const known = readAnswers(
    queryClient,
    lookups.map((lookup) => lookup.key),
  );
  const missing = lookups.filter((lookup) => known[lookup.key] === undefined);
  const askChunk = async (
    legs: RouteLookup[],
  ): Promise<LegRoutesResponse | { failure: string }> => {
    try {
      const { data } = await call({ tripId, legs });
      return data;
    } catch (error) {
      return { failure: toDetail(error) };
    }
  };
  const outcome = await chunk(missing, MAX_LEGS_PER_CALL).reduce<
    Promise<{
      answers: Record<string, RouteAnswer>;
      skipped: LegRouteSkip | null;
      failure: string | null;
      unanswered: number;
    }>
  >(
    async (previous, legs) => {
      const done = await previous;
      if (done.skipped !== null || done.failure !== null) return done;
      const response = await askChunk(legs);
      if ('failure' in response)
        return { ...done, skipped: 'FAILED', failure: response.failure };
      Object.entries(response.legs).forEach(([key, answer]) =>
        queryClient.setQueryData(answerKey(key), answer),
      );
      return {
        answers: { ...done.answers, ...response.legs },
        skipped: response.skipped,
        failure:
          response.skipped === 'FAILED' ? 'The server answered FAILED' : null,
        unanswered:
          done.unanswered +
          (response.skipped === null
            ? legs.filter((leg) => response.legs[leg.key] === undefined).length
            : 0),
      };
    },
    Promise.resolve({
      answers: {},
      skipped: null,
      failure: null,
      unanswered: 0,
    }),
  );
  if (
    outcome.failure === null &&
    outcome.unanswered === 0 &&
    outcome.skipped === null
  ) {
    clearFallback(FALLBACK_KEY);
  } else if (missing.length > 0) {
    reportFallback({
      key: FALLBACK_KEY,
      feature: 'Travel times',
      wanted: 'Minutes between stops from Google Maps',
      used: 'The distance only',
      reason:
        outcome.failure !== null || outcome.unanswered > 0
          ? 'The travel-time lookup failed'
          : `The server skipped it (${outcome.skipped})`,
      cause: {
        stage: 'getWaypointRoutes',
        detail:
          outcome.failure ??
          (outcome.unanswered > 0
            ? `Google failed for ${outcome.unanswered} of them`
            : String(outcome.skipped)),
      },
      facts: [`${missing.length} trips between stops asked`],
    });
  }
  return {
    answers: { ...known, ...outcome.answers },
    skipped: outcome.skipped,
    unanswered: outcome.unanswered,
  };
}

/** Minutes and distance for the trips between stops, asked of the server and never stored; each answer is kept for the session by its key. */
export function useLegRoutes({
  tripId,
  lookups,
  isEnabled,
}: {
  tripId: string;
  lookups: RouteLookup[];
  isEnabled: boolean;
}): {
  answers: Record<string, RouteAnswer>;
  skipped: LegRouteSkip | null;
  isLoading: boolean;
} {
  const queryClient = useQueryClient();
  const unique = [
    ...new Map(lookups.map((lookup) => [lookup.key, lookup])).values(),
  ];
  const sortedKeys = unique.map((lookup) => lookup.key).sort();
  const canAsk = isEnabled && unique.length > 0;
  const query = useQuery({
    queryKey: [
      ...waypointQueryKeys.all,
      'legRoutes',
      tripId,
      sortedKeys,
    ] as const,
    queryFn: () => askRoutes(queryClient, tripId, unique),
    enabled: canAsk,
    staleTime: (current) =>
      current.state.data?.skipped || current.state.data?.unanswered
        ? SKIPPED_STALE_MS
        : Infinity,
    refetchInterval: (current) =>
      current.state.data?.skipped || current.state.data?.unanswered
        ? SKIPPED_STALE_MS
        : false,
    gcTime: Infinity,
    retry: 0,
    placeholderData: keepPreviousData,
  });
  if (!canAsk) return { answers: NO_ANSWERS, skipped: null, isLoading: false };
  return {
    answers: {
      ...readAnswers(
        queryClient,
        unique.map((lookup) => lookup.key),
      ),
      ...(query.data?.answers ?? NO_ANSWERS),
    },
    skipped: query.isError ? 'FAILED' : (query.data?.skipped ?? null),
    isLoading: query.isFetching,
  };
}

interface RouteFromHereInput {
  tripId: string;
  legs: [];
  fromHere: {
    mode: RouteLookup['mode'];
    from: { latitude: number; longitude: number };
    to: LegPoint;
  };
}

/** One live time from where the person is to a place. A plain call: the coordinates are never kept in a query, the store or storage. */
export async function askRouteFromHere(
  input: Omit<RouteFromHereInput, 'legs'>,
): Promise<{ answer: RouteAnswer | null; skipped: LegRouteSkip | null }> {
  const { data } = await httpsCallable<RouteFromHereInput, LegRoutesResponse>(
    functions,
    'getWaypointRoutes',
  )({ ...input, legs: [] });
  return { answer: data.legs.here ?? null, skipped: data.skipped };
}
