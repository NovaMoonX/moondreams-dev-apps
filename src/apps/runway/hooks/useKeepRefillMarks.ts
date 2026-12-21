import { useEffect, useRef } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { useAppSelector } from '@/store';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { keepRefillMarks } from '@apps/runway/store/actions/planActions';
import type { RefillMarkPatch } from '@apps/runway/types';
import {
  selectIsLedgerReady,
  selectRefillMarkPatch,
} from '@apps/runway/store/selectors/runwaySelectors';

/** Saves the day each envelope with a start-again level was last seen full or under its level, so a wait that began before the loaded months survives them. */
export function useKeepRefillMarks() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const isReady = useAppSelector(selectIsLedgerReady);
  const hasPlan = useAppSelector((state) => state.runway.plan !== null);
  const patch = useAppSelector(selectRefillMarkPatch);
  const key = patch === null ? null : JSON.stringify(patch);
  const lastTried = useRef<string | null>(null);

  useEffect(() => {
    if (uid === null || !isReady || !hasPlan || key === null) return;
    if (lastTried.current === key) return;
    lastTried.current = key;
    getRunwayEncryption(uid)
      .then((encryption) =>
        keepRefillMarks(uid, encryption, JSON.parse(key) as RefillMarkPatch),
      )
      .catch((error: unknown) => {
        lastTried.current = null;
        console.error('Full envelopes were not remembered', error);
      });
  }, [uid, isReady, hasPlan, key]);
}
