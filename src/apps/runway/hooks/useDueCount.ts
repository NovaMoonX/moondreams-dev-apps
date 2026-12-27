import type { Lookahead } from '@apps/runway/engine/lookahead';
import { useAutoChecks } from '@apps/runway/hooks/useAutoPay';
import { useSubscriptionTasks } from '@apps/runway/hooks/useBankNotices';
import { useDueBillEntries } from '@apps/runway/hooks/useDueBillEntries';
import { useDueCostRows } from '@apps/runway/hooks/useDueCostRows';

/** How many rows the due card would draw. */
export function useDueCount(lookahead: Lookahead | null, today: number) {
  const bills = useDueBillEntries(lookahead, today);
  const costs = useDueCostRows(lookahead, today);
  const { checks } = useAutoChecks();
  const tasks = useSubscriptionTasks();
  return bills.length + costs.length + checks.length + tasks.length;
}
