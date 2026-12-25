import { useAppSelector } from '@/store';
import { selectHolderMoveTodos } from '@apps/runway/store/selectors/holderMoveSelectors';
import {
  selectAccountPairs,
  selectMarkedMoves,
  selectWaitingBankMoves,
} from '@apps/runway/store/selectors/runwaySelectors';

/** What `AccountMoveList` draws, narrowed to one account when given. */
export function useAccountMoveEntries(accountId?: string) {
  const pairs = useAppSelector(selectAccountPairs);
  const waiting = useAppSelector(selectWaitingBankMoves);
  const todos = useAppSelector(selectHolderMoveTodos);
  const marked = useAppSelector(selectMarkedMoves);
  if (accountId === undefined) return { pairs, waiting, todos, marked };
  return {
    pairs: pairs.filter(
      (pair) =>
        pair.out.accountId === accountId || pair.into.accountId === accountId,
    ),
    waiting: waiting.filter((purchase) => purchase.accountId === accountId),
    marked: marked.filter((purchase) => purchase.accountId === accountId),
    todos: todos.filter(
      (todo) =>
        todo.route.fromAccountId === accountId ||
        todo.route.toAccountId === accountId,
    ),
  };
}
