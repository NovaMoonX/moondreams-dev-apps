import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { httpsCallable } from 'firebase/functions';

import { functions } from '@/lib/firebase/config';
import type { CompareCriterion, ComparePlace } from '@/lib/compare/types';
import { waypointQueryKeys } from '@apps/waypoint/queries/tripTitleQueries';
import type { TripIdea } from '@apps/waypoint/types';
import type { DriveTimeSkip } from '@apps/waypoint/utils/stayCriteria';

const MAX_PAIRS_PER_CALL = 25;

interface RouteMatrixInput {
  tripId: string;
  ideaIds: string[];
  criterionIds: string[];
}

interface RouteMatrixResult {
  minutes: Record<string, Record<string, number | null>>;
  skipped: DriveTimeSkip | null;
}

const FAILED: RouteMatrixResult = { minutes: {}, skipped: 'FAILED' };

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
  const results = await Promise.all(
    chunk(ideaIds, perCall).map(async (ids) => {
      try {
        return (await call({ tripId, ideaIds: ids, criterionIds })).data;
      } catch {
        return FAILED;
      }
    }),
  );
  return mergeResults(results);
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
    staleTime: Infinity,
    retry: false,
    placeholderData: keepPreviousData,
  });
  return {
    minutes: canAsk ? (query.data?.minutes ?? {}) : {},
    skipped: canAsk ? (query.data?.skipped ?? null) : null,
  };
}
