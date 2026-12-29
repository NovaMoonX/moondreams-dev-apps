import { useMemo, useState } from 'react';

import { useAppSelector } from '@/store';
import { usePastPicks } from '@apps/runway/hooks/usePastPicks';
import {
  selectEnvelopes,
  selectRecentPicks,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly } from '@apps/runway/types';
import { getEnvelopeUse, sortByUse } from '@apps/runway/utils/envelopeUse';

/** The live envelopes for a list the person picks from, the ones they pick most lately first. The order is taken when the list's screen or sheet opens, so nothing moves under a finger; one opened before the picks are read settles once, when they are. */
export function useEnvelopesByUse(today: DateOnly) {
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const recent = useAppSelector(selectRecentPicks);
  const { picks: past, isReady } = usePastPicks();
  const liveUse = useMemo(
    () => getEnvelopeUse([...past, ...recent], today),
    [past, recent, today],
  );
  const [heldUse, setHeldUse] = useState(() => (isReady ? liveUse : null));
  if (heldUse === null && isReady) setHeldUse(liveUse);
  const use = heldUse ?? liveUse;
  const sorted = useMemo(
    () => sortByUse(envelopes, ({ item }) => item.id, use),
    [envelopes, use],
  );
  return {
    envelopes: sorted,
    use,
    /** False until something was picked, when the order is still the plan's. */
    isByUse: envelopes.some(({ item }) => use.has(item.id)),
  };
}
