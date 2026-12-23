import { useAppSelector } from '@/store';
import { usePaydayContext } from '@apps/runway/hooks/useComingUp';
import type { ListedDay } from '@apps/runway/engine/depositDays';
import { selectPayTransfers } from '@apps/runway/store/selectors/moveSelectors';
import {
  selectEffectiveSplit,
  selectOpenDay,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getPaydaySteps } from '@apps/runway/utils/paydaySteps';

export function useTodoCount(
  days: readonly ListedDay[],
  today: number,
  nextPayOn: number | null,
) {
  const context = usePaydayContext(today);
  return useAppSelector((state) =>
    days.reduce((sum, day) => {
      const doneLineIds = selectOpenDay(state, day.dayKey)?.doneLineIds ?? [];
      const notes = selectOpenDay(state, day.dayKey)?.moveNotes ?? {};
      const hopIds = new Set([
        ...selectPayTransfers(state, today, day.dayKey).transfers.map(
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
      return sum + rows.bills.length + rows.costs.length + hopIds.size;
    }, 0),
  );
}
