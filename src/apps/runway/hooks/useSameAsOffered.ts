import { useAppSelector } from '@/store';
import { findPurchaseMatches } from '@apps/runway/engine/matching';
import {
  selectHistoryDuplicates,
  selectHistoryPurchases,
  selectLinkWaiting,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenPurchase } from '@apps/runway/types';

export function useSameAsOffered(purchase: OpenPurchase): OpenPurchase[] {
  const waiting = useAppSelector(selectLinkWaiting);
  const windowPurchases = useAppSelector((state) => state.runway.purchases);
  const purchases = useAppSelector(selectHistoryPurchases);
  const historyOffers = useAppSelector(
    (state) => selectHistoryDuplicates(state).offers,
  );
  const offeredIds =
    findPurchaseMatches(waiting, windowPurchases).offers.get(purchase.id) ??
    historyOffers.get(purchase.id) ??
    [];
  return offeredIds.flatMap((id) =>
    purchases.filter((entry) => entry.id === id),
  );
}
