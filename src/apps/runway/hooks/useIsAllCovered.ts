import { useSkippedPicks } from '@apps/runway/hooks/useSkippedPicks';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectConfirmedEver,
  selectEnvelopes,
  selectListedDays,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly } from '@apps/runway/types';
import {
  isEveryEnvelopeFunded,
  isPlanCovered,
} from '@apps/runway/utils/homeCards';
import { useAppSelector } from '@/store';

/**
 * What the line under Free to Spend may claim today. All covered: a pay has been confirmed, every envelope has been
 * given money, and nothing is short, undated, due, skipped or waiting on a pay.
 */
export function useIsAllCovered(today: DateOnly, lookahead: Lookahead | null) {
  const skipped = useSkippedPicks(today);
  const isPayWaiting = useAppSelector((state) =>
    selectListedDays(state, today).open.some(
      (day) => day.on <= today && day.status !== 'notArrived',
    ),
  );
  const confirmedEver = useAppSelector(selectConfirmedEver);
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const balances = useAppSelector(selectBalances);
  return {
    isBeforeFirstPay: confirmedEver === 'no' && !isPayWaiting,
    isAllCovered:
      confirmedEver === 'yes' &&
      !isPayWaiting &&
      skipped.length === 0 &&
      isPlanCovered(lookahead) &&
      isEveryEnvelopeFunded(
        envelopes.map(({ item }) => item.id),
        balances.assignedByItem,
      ),
  };
}
