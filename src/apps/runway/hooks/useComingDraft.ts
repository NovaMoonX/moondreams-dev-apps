import { useAppSelector } from '@/store';
import {
  selectComingDraft,
  selectIsDraftWalked,
} from '@apps/runway/store/selectors/lookaheadSelectors';
import { selectIsLedgerReady } from '@apps/runway/store/selectors/runwaySelectors';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';

/** `selectComingDraft` without blocking a paint: undefined while a pay that needs the walk waits for it, so no other figure shows first. */
export function useComingDraft(dayKey: string | null, today: number) {
  const isReady = useAppSelector(selectIsLedgerReady);
  const lookahead = useDeferredLookahead(today, isReady);
  return useAppSelector((state) => {
    if (dayKey === null) return null;
    if (!lookahead && selectIsDraftWalked(state, dayKey, today)) {
      return undefined;
    }
    return selectComingDraft(state, dayKey, today, { lookahead });
  });
}
