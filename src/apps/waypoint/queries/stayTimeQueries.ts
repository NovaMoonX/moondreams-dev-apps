import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { httpsCallable } from 'firebase/functions';

import { clearFallback, reportFallback } from '@/lib/fallbacks/fallbacks';
import { functions } from '@/lib/firebase/config';
import type { CompareCriterion, ComparePlace } from '@/lib/compare/types';
import { waypointQueryKeys } from '@apps/waypoint/queries/tripTitleQueries';
import type { TripIdea } from '@apps/waypoint/types';
import type { DriveTimeSkip } from '@apps/waypoint/utils/stayCriteria';

const MAX_PAIRS_PER_CALL = 25;
const SKIPPED_STALE_MS = 5 * 60_000;
const FALLBACK_KEY = 'waypoint-stay-drive-times';

interface RouteMatrixInput {
  tripId: string;
  ideaIds: string[];
  criterionIds: string[];
}

interface RouteMatrixResponse {
  minutes: Record<string, Record<string, number | null>>;
  skipped: DriveTimeSkip | null;
}

interface RouteMatrixResult extends RouteMatrixResponse {
  failure: string | null;
}

interface ChunkOutcome {
  result: RouteMatrixResponse;
  failure: string | null;
}

const NO_MINUTES: RouteMatrixResponse['minutes'] = {};

const FAILED: RouteMatrixResponse = { minutes: NO_MINUTES, skipped: 'FAILED' };
const SERVER_FAILED = 'The server answered FAILED';

const toDetail = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const placeKey = (place: ComparePlace) =>
  `${place.latitude},${place.longitude}`;

const chunk = <T>(list: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, index) =>
    list.slice(index * size, (index + 1) * size),
  );

const mergeResults = (results: RouteMatrixResponse[]): RouteMatrixResponse => ({
  minutes: results.reduce<RouteMatrixResponse['minutes']>(
    (all, result) => ({ ...all, ...result.minutes }),
    {},
  ),
  skipped: results.find((result) => result.skipped !== null)?.skipped ?? null,
});

async function askRouteMatrix(
  tripId: string,
  ideaIds: string[],
  criterionIds: string[],
): Promise<RouteMatrixResult> {
  const call = httpsCallable<RouteMatrixInput, RouteMatrixResult>(
    functions,
    'getWaypointRouteMatrix',
  );
  const perCall = Math.max(
    1,
    Math.floor(MAX_PAIRS_PER_CALL / criterionIds.length),
  );
  const askChunk = async (ids: string[]): Promise<ChunkOutcome> => {
    try {
      const { data } = await call({ tripId, ideaIds: ids, criterionIds });
      return { result: data, failure: null };
    } catch (error) {
      return { result: FAILED, failure: toDetail(error) };
    }
  };
  const outcomes = await chunk(ideaIds, perCall).reduce<
    Promise<ChunkOutcome[]>
  >(async (previous, ids) => {
    const done = await previous;
    const first = await askChunk(ids);
    return [...done, first.failure === null ? first : await askChunk(ids)];
  }, Promise.resolve([]));
  const merged = mergeResults(outcomes.map((outcome) => outcome.result));
  const failure =
    outcomes.find((outcome) => outcome.failure !== null)?.failure ??
    (merged.skipped === 'FAILED' ? SERVER_FAILED : null);
  if (failure === null) {
    if (merged.skipped === null) clearFallback(FALLBACK_KEY);
    return { ...merged, failure: null };
  }
  reportFallback({
    key: FALLBACK_KEY,
    feature: 'Drive times',
    wanted: 'Drive minutes from each stay to the places that matter',
    used: 'Not known',
    reason: 'The drive-time lookup failed',
    cause: { stage: 'getWaypointRouteMatrix', detail: failure },
    facts: [
      `${ideaIds.length} stays`,
      `${criterionIds.length} places`,
      `${outcomes.filter((outcome) => outcome.failure !== null).length} of ${outcomes.length} calls failed`,
    ],
  });
  return { ...merged, failure };
}

/** Minutes from each stay idea that has a place to each "time to a place" criterion, asked of the server and never stored. */
export function useStayTimes(
  tripId: string,
  items: TripIdea[],
  criteria: CompareCriterion[],
  isEnabled: boolean,
) {
  const asked = criteria.flatMap((criterion) =>
    criterion.kind === 'TIME_TO' && criterion.place !== null
      ? [{ id: criterion.id, place: criterion.place }]
      : [],
  );
  const located = items.flatMap((idea) =>
    idea.stay?.candidate.location
      ? [{ id: idea.id, place: idea.stay.candidate.location }]
      : [],
  );
  const canAsk = isEnabled && asked.length > 0 && located.length > 0;
  const criterionIds = asked.map((entry) => entry.id).sort();
  const ideaIds = located.map((entry) => entry.id).sort();
  const query = useQuery({
    queryKey: [
      ...waypointQueryKeys.all,
      'stayTimes',
      tripId,
      located.map((entry) => `${entry.id}@${placeKey(entry.place)}`).sort(),
      asked.map((entry) => `${entry.id}@${placeKey(entry.place)}`).sort(),
    ] as const,
    queryFn: () => askRouteMatrix(tripId, ideaIds, criterionIds),
    enabled: canAsk,
    staleTime: (current) =>
      current.state.data?.skipped ? SKIPPED_STALE_MS : Infinity,
    retry: 0,
    placeholderData: keepPreviousData,
  });
  if (!canAsk) {
    return { minutes: NO_MINUTES, skipped: null, error: null };
  }
  return {
    minutes: query.data?.minutes ?? NO_MINUTES,
    skipped: query.isError ? FAILED.skipped : (query.data?.skipped ?? null),
    error: query.isError
      ? toDetail(query.error)
      : (query.data?.failure ?? null),
  };
}
