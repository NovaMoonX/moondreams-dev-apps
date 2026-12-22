import { useSkippedPicks } from '@apps/runway/hooks/useSkippedPicks';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import { selectListedDays } from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly } from '@apps/runway/types';
import { isPlanCovered } from '@apps/runway/utils/homeCards';
import { useAppSelector } from '@/store';

/** Whether "already taken care of" is true today: nothing short, undated, due, skipped or waiting on a pay that hasn't been confirmed. */
export function useIsAllCovered(today: DateOnly, lookahead: Lookahead | null) {
  const skipped = useSkippedPicks(today);
  const isPayWaiting = useAppSelector((state) =>
    selectListedDays(state, today).open.some(
      (day) => day.on <= today && day.status !== 'notArrived',
    ),
  );
  return !isPayWaiting && skipped.length === 0 && isPlanCovered(lookahead);
}
