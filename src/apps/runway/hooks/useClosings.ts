import { useEffect, useRef, useState } from 'react';

import { useAppDispatch, useAppSelector, type RootState } from '@/store';
import { useStore } from 'react-redux';
import { clearFallback, reportFallback } from '@/lib/fallbacks/fallbacks';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { rebuildClosings } from '@apps/runway/store/actions/closingActions';
import { setFailedRebuild } from '@apps/runway/store/runwaySlice';
import {
  selectHistory,
  selectRebuildNeedKey,
} from '@apps/runway/store/selectors/historySelectors';
import { selectIsPlanItemsLoaded } from '@apps/runway/store/selectors/runwaySelectors';

/** How long a finished rebuild is given for the plan to show it before the history stops waiting. */
const SETTLE_MS = 10_000;

const HELD_FALLBACK_KEY = 'runway-history-held';

/**
 * Rebuilds the closings only when no closing applies at all: a plan with months behind it and none yet, or
 * a write into its first month. Any other stale or late closing is the server's to rebuild while the app
 * reads on the newest one that still applies. One rebuild runs at a time; one that fails shows a
 * "try again", and `retry` clears that.
 */
export function useClosings(uid: string | null) {
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const needKey = useAppSelector(selectRebuildNeedKey);
  const isItemsLoaded = useAppSelector(selectIsPlanItemsLoaded);
  const failedRebuild = useAppSelector((state) => state.runway.failedRebuild);
  const keyStatus = useAppSelector((state) => state.runway.keyStatus);
  const historyStatus = useAppSelector((state) => selectHistory(state).status);
  const shownFrom = useAppSelector((state) => state.runway.shown?.from ?? null);
  const [round, setRound] = useState(0);
  const run = useRef({ isRunning: false, lastDone: '' });

  useEffect(() => {
    if (needKey === '') run.current.lastDone = '';
    if (
      !uid ||
      keyStatus !== 'ready' ||
      !isItemsLoaded ||
      needKey === '' ||
      run.current.isRunning ||
      run.current.lastDone === needKey
    ) {
      return;
    }
    run.current.isRunning = true;
    const billIds = new Set(
      store
        .getState()
        .runway.items.filter((item) => item.kind === 'bill')
        .map((item) => item.id),
    );

    getRunwayEncryption(uid)
      .then((encryption) => rebuildClosings(uid, encryption, billIds))
      .then(() => {
        run.current.lastDone = needKey;
        setTimeout(() => {
          const current = selectRebuildNeedKey(store.getState());
          if (current === needKey) dispatch(setFailedRebuild(needKey));
        }, SETTLE_MS);
      })
      .catch((error: unknown) => {
        console.error('The history was not updated', error);
        run.current.lastDone = '';
        dispatch(setFailedRebuild(needKey));
      })
      .finally(() => {
        run.current.isRunning = false;
        setRound((current) => current + 1);
      });
  }, [
    uid,
    keyStatus,
    isItemsLoaded,
    needKey,
    failedRebuild,
    round,
    dispatch,
    store,
  ]);

  useEffect(() => {
    const isHeld =
      shownFrom !== null &&
      (historyStatus === 'building' || historyStatus === 'failed');
    if (!isHeld) {
      clearFallback(HELD_FALLBACK_KEY);
      return;
    }
    reportFallback({
      key: HELD_FALLBACK_KEY,
      feature: 'Runway history',
      wanted: 'figures from the rebuilt history',
      used: `the figures last shown, read from ${new Date(shownFrom).toISOString().slice(0, 10)}`,
      reason:
        historyStatus === 'failed'
          ? 'rebuilding the history failed'
          : 'the history is being rebuilt',
      cause: {
        stage: historyStatus === 'failed' ? 'rebuild failed' : 'rebuilding',
        detail: needKey === '' ? (failedRebuild ?? 'no rebuild key') : needKey,
      },
    });
  }, [historyStatus, shownFrom, needKey, failedRebuild]);

  useEffect(() => () => clearFallback(HELD_FALLBACK_KEY), []);

  const retry = () => {
    run.current.lastDone = '';
    dispatch(setFailedRebuild(null));
  };
  return { retry };
}
