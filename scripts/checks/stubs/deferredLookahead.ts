import { useAppSelector } from '@/store';
import { selectLookahead } from '@apps/runway/store/selectors/lookaheadSelectors';

// Nothing paints in a check, so the walk is read at once.
export function useDeferredLookahead(today: number, isReady: boolean) {
  return useAppSelector((state) =>
    isReady ? selectLookahead(state, today) : null,
  );
}
