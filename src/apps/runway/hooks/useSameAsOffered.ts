import { useAppSelector } from '@/store';
import { pickLikelyTwins } from '@apps/runway/engine/matching';
import { selectSameAsOffers } from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenPurchase } from '@apps/runway/types';

/** `isLikelyOnly` for a question nobody asked for; an opened purchase offers them all. */
export function useSameAsOffered(
  purchase: OpenPurchase,
  isLikelyOnly = false,
): OpenPurchase[] {
  const offers = useAppSelector(selectSameAsOffers);
  const offered = offers.get(purchase.id) ?? [];
  return isLikelyOnly ? pickLikelyTwins(purchase, offered) : offered;
}
