import { useAppSelector } from '@/store';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import { useAutoChecks } from '@apps/runway/hooks/useAutoPay';
import { useDueBillEntries } from '@apps/runway/hooks/useDueBillEntries';
import { useDueCards } from '@apps/runway/hooks/useDueCards';
import { useDueCostRows } from '@apps/runway/hooks/useDueCostRows';
import { useSubscriptionTasks } from '@apps/runway/hooks/useBankNotices';
import { selectEffectiveSplit } from '@apps/runway/store/selectors/runwaySelectors';
import { splitDueNow } from '@apps/runway/utils/paydaySteps';

/** The one list of what is due now beside these pays' own rows, which the walk's second step, a day's to-dos and their count all read. */
export function useDueNow(
  days: readonly { dayKey: string; on: number }[],
  lookahead: Lookahead | null,
  today: number,
) {
  // One string, so the store's answer compares equal until a line really changes.
  const listedIds = useAppSelector((state) =>
    days
      .flatMap((day) =>
        (selectEffectiveSplit(state, day.dayKey)?.lines ?? []).flatMap(
          (line) => (line.cents > 0 ? [line.costId ?? line.itemId] : []),
        ),
      )
      .join(),
  );
  const otherDue =
    lookahead &&
    splitDueNow(
      lookahead,
      new Set(listedIds.split(',')),
      Math.min(...days.map((day) => day.on)),
    );
  const bills = useDueBillEntries(otherDue, today);
  const costs = useDueCostRows(otherDue, today);
  const { checks } = useAutoChecks();
  const subscriptionTasks = useSubscriptionTasks();
  const { listedDueCards } = useDueCards(today);
  const pastCards = listedDueCards.filter((card) => card.isPastDue);
  const carded = [
    ...bills.map((entry) => ({ ...entry, id: entry.billId })),
    ...costs.map(({ entry }) => ({ ...entry, id: entry.costId })),
  ];
  return {
    otherDue,
    pastCards,
    carded,
    count:
      bills.length +
      costs.length +
      checks.length +
      subscriptionTasks.length +
      pastCards.length,
  };
}
