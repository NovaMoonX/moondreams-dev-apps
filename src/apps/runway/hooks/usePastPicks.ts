import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/hooks/useAuth';
import { useAppSelector } from '@/store';
import { isTrackingLevel } from '@apps/runway/engine/level';
import { pastPicksQueryOptions } from '@apps/runway/queries/pastPicksQueries';
import { selectRecentFrom } from '@apps/runway/store/selectors/historySelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import type { EnvelopePick } from '@apps/runway/utils/envelopeUse';

const NO_PICKS: EnvelopePick[] = [];

/** The picks from before the recent window, read once a visit. Ready also when the read failed or is waiting for a connection, since the window's own picks still order a list. */
export function usePastPicks() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const recentFrom = useAppSelector(selectRecentFrom);
  const isTrack = useAppSelector((state) =>
    isTrackingLevel(selectLevel(state)),
  );
  const { data, isFetched, fetchStatus } = useQuery({
    ...pastPicksQueryOptions(uid ?? '', recentFrom ?? 0),
    enabled: uid !== null && recentFrom !== null && isTrack,
  });
  const isReady =
    recentFrom !== null && (!isTrack || isFetched || fetchStatus === 'paused');
  return { picks: data ?? NO_PICKS, isReady };
}
