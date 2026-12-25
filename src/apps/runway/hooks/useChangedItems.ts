import { useMemo } from 'react';

import { useAppSelector } from '@/store';
import {
  selectBills,
  selectEnvelopes,
  selectGoals,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  getFundedEvery,
  type ChangedItem,
} from '@apps/runway/utils/describeChange';

export function useChangedItems(today: number): Record<string, ChangedItem> {
  const bills = useAppSelector((state) => selectBills(state, today));
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));

  return useMemo(() => {
    const all = [...bills, ...envelopes, ...goals].map(({ item, version }) => ({
      id: item.id,
      priority: version.payload.priority,
      orderIndex: version.payload.orderIndex,
      every: getFundedEvery(version.payload),
    }));
    const billIds = new Set(bills.map(({ item }) => item.id));
    const goalIds = new Set(goals.map(({ item }) => item.id));
    return Object.fromEntries(
      all.map(({ id, priority, orderIndex, every }) => [
        id,
        {
          priority,
          every,
          isBill: billIds.has(id),
          isGoal: goalIds.has(id),
          isLast: all.every(
            (other) =>
              other.priority !== priority || other.orderIndex <= orderIndex,
          ),
        },
      ]),
    );
  }, [bills, envelopes, goals]);
}
