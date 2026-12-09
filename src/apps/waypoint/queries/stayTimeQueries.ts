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

interface RouteMatrixResult {
  minutes: Record<string, Record<string, number | null>>;
  skipped: DriveTimeSkip | null;
}

interface ChunkOutcome {
  result: RouteMatrixResult;
  failure: string | null;
}

const NO_MINUTES: RouteMatrixResult['minutes'] = {};

const FAILED: RouteMatrixResult = { minutes: NO_MINUTES, skipped: 'FAILED' };

const toDetail = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const placeKey = (place: ComparePlace) =>
  `${place.latitude},${place.longitude}`;

const chunk = <T>(list: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, index) =>
    list.slice(index * size, (index + 1) * size),
  );

const mergeResults = (results: RouteMatrixResult[]): RouteMatrixResult => ({
  minutes: results.reduce<RouteMatrixResult['minutes']>(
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
  const outcomes = await chunk(ideaIds, perCall).reduce<
    Promise<ChunkOutcome[]>
  >(async (previous, ids) => {
    const done = await previous;
    try {
      const { data } = await call({ tripId, ideaIds: ids, criterionIds });
      return [...done, { result: data, failure: null }];
    } catch (error) {
      return [...done, { result: FAILED, failure: toDetail(error) }];
    }
  }, Promise.resolve([]));
  const merged = mergeResults(outcomes.map((outcome) => outcome.result));
  const failure = outcomes.find((outcome) => outcome.failure !== null)?.failure;
  if (failure !== undefined && failure !== null) {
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
  } else if (merged.skipped === null) {
    clearFallback(FALLBACK_KEY);
  }
  if (merged.skipped === 'FAILED' && Object.keys(merged.minutes).length === 0) {
    throw new Error(failure ?? 'The drive-time lookup failed.');
  }
  return merged;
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
    retry: 1,
    placeholderData: keepPreviousData,
  });
  if (!canAsk) return { minutes: NO_MINUTES, skipped: null, error: null };
  if (query.isError) {
    return {
      minutes: FAILED.minutes,
      skipped: FAILED.skipped,
      error: toDetail(query.error),
    };
  }
  return {
    minutes: query.data?.minutes ?? NO_MINUTES,
    skipped: query.data?.skipped ?? null,
    error: null,
  };
}
