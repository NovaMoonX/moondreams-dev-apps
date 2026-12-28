import { useMemo, useState } from 'react';

import { useAppSelector } from '@/store';
import {
  selectEnvelopes,
  selectEnvelopeUse,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly } from '@apps/runway/types';
import { sortByUse } from '@apps/runway/utils/envelopeUse';

/** The live envelopes for a list the person picks from, the ones they pick most lately first. The order is taken when the list opens, so nothing moves under a finger. */
export function useEnvelopesByUse(today: DateOnly) {
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const liveUse = useAppSelector((state) => selectEnvelopeUse(state, today));
  const [openingUse] = useState(() => (liveUse.size > 0 ? liveUse : null));
  const use = openingUse ?? liveUse;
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
