import type { RootState } from '@/store';
import { selectBillPayments } from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly, OpenMove } from '@apps/runway/types';

/** Every bill's payments as they would stand with one more move, made after every other. */
export const selectBillPaymentsWithMove = (
  state: RootState,
  today: DateOnly,
  move: OpenMove,
) =>
  selectBillPayments(
    {
      ...state,
      runway: {
        ...state.runway,
        moves: [
          // A save in flight already holds this move in the store.
          ...state.runway.moves.filter((entry) => entry.id !== move.id),
          { ...move, createdAt: Number.MAX_SAFE_INTEGER },
        ],
      },
    },
    today,
  );
