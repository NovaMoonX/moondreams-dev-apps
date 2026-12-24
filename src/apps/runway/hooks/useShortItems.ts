import { useAppSelector } from '@/store';
import { useBillShorts } from '@apps/runway/hooks/useBillShorts';
import { useDueBillEntries } from '@apps/runway/hooks/useDueBillEntries';
import { selectIsLedgerReady } from '@apps/runway/store/selectors/runwaySelectors';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import { selectShortItems } from '@apps/runway/utils/shortItems';

export function useShortItems(today: number) {
  const isReady = useAppSelector(selectIsLedgerReady);
  const lookahead = useDeferredLookahead(today, isReady);
  const dueBills = useDueBillEntries(lookahead, today);
  const billShorts = useBillShorts(today, lookahead, dueBills);
  return selectShortItems({ today, lookahead, billShorts });
}
