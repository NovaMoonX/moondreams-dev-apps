import type { RootState } from '@/store';
import { selectBillPayments } from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly, OpenMove } from '@apps/runway/types';

/** Every bill's payments as they would stand with one more move. */
export const selectBillPaymentsWithMove = (
  state: RootState,
  today: DateOnly,
  move: OpenMove,
) =>
  selectBillPayments(
    {
      ...state,
      runway: { ...state.runway, moves: [...state.runway.moves, move] },
    },
    today,
  );
