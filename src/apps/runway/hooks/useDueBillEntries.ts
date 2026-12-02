import { useAppSelector } from '@/store';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import { getPutOffUntil } from '@apps/runway/utils/putOff';

/** The unpaid bill payments the to-pay card draws, leaving out those put off to a later day and none until the put-off notes have loaded; Home and Bills ask the same entries whether anything is due. */
export function useDueBillEntries(
  lookahead: Lookahead | null,
  today: number,
): Lookahead['due'] {
  const reminders = useAppSelector((state) => state.runway.billReminders);
  const isLoaded = useAppSelector(
    (state) => state.runway.isBillRemindersLoaded,
  );
  if (!isLoaded) return [];
  return (lookahead?.due ?? []).filter(
    (entry) =>
      getPutOffUntil(reminders, entry.billId, entry.dueOn, today) === null,
  );
}
