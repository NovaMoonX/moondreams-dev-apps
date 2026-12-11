import { useEffect, useRef, useState } from 'react';

import { useAppDispatch, useAppSelector, type RootState } from '@/store';
import { useStore } from 'react-redux';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { rebuildClosings } from '@apps/runway/store/actions/closingActions';
import { setFailedRebuild } from '@apps/runway/store/runwaySlice';
import { selectRebuildNeedKey } from '@apps/runway/store/selectors/historySelectors';
import { selectIsPlanItemsLoaded } from '@apps/runway/store/selectors/runwaySelectors';

/** How long a finished rebuild is given for the plan to show it before the history stops waiting. */
const SETTLE_MS = 10_000;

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

  const retry = () => {
    run.current.lastDone = '';
    dispatch(setFailedRebuild(null));
  };
  return { retry };
}
