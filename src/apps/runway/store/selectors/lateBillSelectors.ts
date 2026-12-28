import type { RootState } from '@/store';
import { selectBillPayments } from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly, OpenMove } from '@apps/runway/types';

/** The moves with `move` made on top, in place of a saved one of the same id: a save in flight already holds it. */
export const withMove = (moves: readonly OpenMove[], move: OpenMove) => [
  ...moves.filter((entry) => entry.id !== move.id),
  move,
];

/** The state as it would stand with more moves, made after every other in the order given. */
export const stateWithMoves = (
  state: RootState,
  moves: readonly OpenMove[],
): RootState => ({
  ...state,
  runway: {
    ...state.runway,
    moves: moves.reduce(
      (list, move, index) =>
        withMove(list, {
          ...move,
          createdAt: Number.MAX_SAFE_INTEGER - moves.length + index,
        }),
      state.runway.moves,
    ),
  },
});

/** Every bill's payments as they would stand with one more move, made after every other. */
export const selectBillPaymentsWithMove = (
  state: RootState,
  today: DateOnly,
  move: OpenMove,
) => selectBillPayments(stateWithMoves(state, [move]), today);
