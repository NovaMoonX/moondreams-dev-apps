import { useAppSelector, type RootState } from '@/store';
import { usePaydayContext } from '@apps/runway/hooks/useComingUp';
import type { ListedDay } from '@apps/runway/engine/depositDays';
import { selectPayTransfers } from '@apps/runway/store/selectors/moveSelectors';
import {
  selectEffectiveSplit,
  selectIsDayCorrectable,
  selectOpenDay,
} from '@apps/runway/store/selectors/runwaySelectors';
import { usePayDays } from '@apps/runway/screens/days/payday/usePayDays';
import {
  getPaydaySteps,
  type PaydayContext,
} from '@apps/runway/utils/paydaySteps';

const getDayTodos = (
  state: RootState,
  context: Omit<PaydayContext, 'nextPayOn'>,
  day: ListedDay,
  nextPayOn: number | null,
) => {
  const doneLineIds = selectOpenDay(state, day.dayKey)?.doneLineIds ?? [];
  const notes = selectOpenDay(state, day.dayKey)?.moveNotes ?? {};
  const hopIds = new Set([
    ...selectPayTransfers(state, context.today, day.dayKey).transfers.map(
      (transfer) => transfer.lineId,
    ),
    ...Object.keys(notes).filter((lineId) => doneLineIds.includes(lineId)),
  ]);
  const { today: rows } = getPaydaySteps(
    {
      dayKey: day.dayKey,
      on: day.on,
      lines: selectEffectiveSplit(state, day.dayKey)?.lines ?? [],
      doneLineIds,
    },
    { ...context, nextPayOn },
  );
  return { ...rows, hopIds: [...hopIds], done: new Set(doneLineIds) };
};

export function useTodoCount(
  days: readonly ListedDay[],
  today: number,
  nextPayOn: number | null,
) {
  const context = usePaydayContext(today);
  return useAppSelector((state) =>
    days.reduce((sum, day) => {
      const todos = getDayTodos(state, context, day, nextPayOn);
      return (
        sum + todos.bills.length + todos.costs.length + todos.hopIds.length
      );
    }, 0),
  );
}

/** How many of a pay's to-dos were never ticked once a later pay has come; 0 before then, and for a pay that can't be changed. */
export function useUntickedCount(day: ListedDay) {
  const { today, nextPayOn } = usePayDays(day.dayKey);
  const context = usePaydayContext(today);
  return useAppSelector((state) => {
    const isFollowed = nextPayOn !== null && nextPayOn <= today;
    if (
      day.status !== 'confirmed' ||
      !isFollowed ||
      !selectIsDayCorrectable(state, day.dayKey)
    )
      return 0;
    const todos = getDayTodos(state, context, day, nextPayOn);
    return (
      todos.bills.filter(({ line, payment }) =>
        payment ? payment.paid === null : !todos.done.has(line.lineId),
      ).length +
      todos.costs.filter(({ payment }) => !payment.paid).length +
      todos.hopIds.filter((lineId) => !todos.done.has(lineId)).length
    );
  });
}
