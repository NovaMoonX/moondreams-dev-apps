import { useAppSelector, type RootState } from '@/store';
import { usePaydayContext } from '@apps/runway/hooks/useComingUp';
import type { ListedDay } from '@apps/runway/engine/depositDays';
import { getLineTitle } from '@apps/runway/engine/differences';
import { HORIZON_WORDS } from '@apps/runway/constants';
import {
  selectDayMoveState,
  selectPayTransfers,
} from '@apps/runway/store/selectors/moveSelectors';
import {
  selectEffectiveSplit,
  selectIsDayCorrectable,
  selectOpenDay,
} from '@apps/runway/store/selectors/runwaySelectors';
import { usePayDays } from '@apps/runway/screens/days/payday/usePayDays';
import {
  countOpenTodos,
  getPaydaySteps,
  getRowShortCents,
  isCoverSaidByRow,
  isQuietBillRow,
  omitCardedRows,
  type CardedPayment,
  type PaydayContext,
} from '@apps/runway/utils/paydaySteps';

const getDayTodos = (
  state: RootState,
  context: Omit<PaydayContext, 'nextPayOn'>,
  day: ListedDay,
  nextPayOn: number | null,
) => {
  const { done } = selectDayMoveState(state, context.today, day.dayKey);
  const notes = selectOpenDay(state, day.dayKey)?.moveNotes ?? {};
  const hopIds = new Set([
    ...selectPayTransfers(state, context.today, day.dayKey).transfers.map(
      (transfer) => transfer.lineId,
    ),
    ...Object.keys(notes).filter((lineId) => done.has(lineId)),
  ]);
  const { today: rows } = getPaydaySteps(
    {
      dayKey: day.dayKey,
      on: day.on,
      lines: selectEffectiveSplit(state, day.dayKey)?.lines ?? [],
    },
    { ...context, nextPayOn },
  );
  return { ...rows, hopIds: [...hopIds], done };
};

export function useTodoCount(
  days: readonly ListedDay[],
  today: number,
  nextPayOn: number | null,
  carded: readonly CardedPayment[],
) {
  const context = usePaydayContext(today);
  const getSum =
    (count: (todos: ReturnType<typeof getDayTodos>) => number) =>
    (state: RootState) =>
      days.reduce((sum, day) => {
        const todos = getDayTodos(state, context, day, nextPayOn);
        return (
          sum +
          count({
            ...todos,
            bills: omitCardedRows(todos.bills, carded),
            costs: omitCardedRows(todos.costs, carded),
          })
        );
      }, 0);
  const rows = useAppSelector(
    getSum(
      ({ bills, costs, hopIds }) => bills.length + costs.length + hopIds.length,
    ),
  );
  const open = useAppSelector(
    getSum((todos) =>
      countOpenTodos({
        ...todos,
        bills: todos.bills.filter((row) => !isQuietBillRow(row, today)),
      }),
    ),
  );
  const billRows = useAppSelector((state) =>
    days
      .flatMap((day) =>
        omitCardedRows(
          getDayTodos(state, context, day, nextPayOn).bills,
          carded,
        ).map((row) => {
          const isShort = getRowShortCents(row, nextPayOn, context) > 0;
          const saysCover = isCoverSaidByRow(row, nextPayOn, context);
          return `${row.line.itemId}:${isShort ? row.payment?.dueOn : 0}:${saysCover ? 1 : 0}:${row.payment?.dueOn ?? 0}`;
        }),
      )
      .join(),
  );
  // One string, so the store's answer compares equal until a line really changes.
  const toPay = useAppSelector((state) =>
    days
      .flatMap((day) => {
        const todos = getDayTodos(state, context, day, nextPayOn);
        const isDue = (row: {
          payment: { paid: object | null; dueOn: number } | null;
        }) =>
          row.payment !== null &&
          row.payment.paid === null &&
          row.payment.dueOn <= today;
        return [
          ...omitCardedRows(todos.bills, carded)
            .filter(isDue)
            .map((row) => getLineTitle(row.line)),
          ...omitCardedRows(todos.costs, carded)
            .filter(isDue)
            .map((row) =>
              HORIZON_WORDS.costLineName(row.cost.name, row.horizon.name),
            ),
        ];
      })
      .join('\n'),
  );
  return {
    rows,
    open,
    toPay: toPay === '' ? [] : toPay.split('\n'),
    billRows: (billRows === '' ? [] : billRows.split(',')).map((row) => {
      const [billId, dueOn, saysCover, ownDueOn] = row.split(':');
      return {
        billId,
        dueOn: Number(dueOn),
        saysCover: saysCover === '1',
        ownDueOn: Number(ownDueOn),
      };
    }),
  };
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
    return countOpenTodos(getDayTodos(state, context, day, nextPayOn));
  });
}
