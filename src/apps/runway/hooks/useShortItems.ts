import { useMemo } from 'react';

import { useAppSelector } from '@/store';
import { selectBillCover } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectComingDays,
  selectIsLedgerReady,
} from '@apps/runway/store/selectors/runwaySelectors';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import { selectShortItems } from '@apps/runway/utils/shortItems';

export function useShortItems(today: number) {
  const isReady = useAppSelector(selectIsLedgerReady);
  const lookahead = useDeferredLookahead(today, isReady);
  const billCover = useAppSelector(selectBillCover);
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  return useMemo(
    () => selectShortItems({ today, lookahead, billCover, comingDays }),
    [today, lookahead, billCover, comingDays],
  );
}
