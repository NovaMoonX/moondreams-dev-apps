import { useEffect, useRef } from 'react';
import { useStore } from 'react-redux';

import { useAuth } from '@/hooks/useAuth';
import { useAppSelector, type RootState } from '@/store';
import { SPEND_SEEN_MIN_GAP_MS } from '@apps/runway/constants';
import { isTrackingLevel } from '@apps/runway/engine/level';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { setSpendSeen } from '@apps/runway/store/actions/walletActions';

/** Marks the plan once per landing on Spend, so the Wallet card can count what is new since; a mark under a minute old is left alone. */
export function useSpendSeen() {
  const { user } = useAuth();
  const store = useStore<RootState>();
  const uid = user?.uid ?? null;
  const hasPlan = useAppSelector((state) => state.runway.plan !== null);
  const isTracking = isTrackingLevel(useAppSelector(selectLevel));
  const hasMarked = useRef(false);

  useEffect(() => {
    if (uid === null || !hasPlan || !isTracking || hasMarked.current) return;
    hasMarked.current = true;
    const stored = store.getState().runway.plan?.spendSeenAt ?? null;
    if (stored !== null && Date.now() - stored < SPEND_SEEN_MIN_GAP_MS) return;
    setSpendSeen(uid).catch((error: unknown) =>
      console.error('Spend was not marked seen', error),
    );
  }, [uid, hasPlan, isTracking, store]);
}
