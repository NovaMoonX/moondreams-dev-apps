import { useAppSelector } from '@/store';
import { getSideKey } from '@apps/runway/engine/emailTwins';
import { selectNotSharedSides } from '@apps/runway/store/selectors/bankSharingSelectors';
import { selectAllCards } from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenPurchase } from '@apps/runway/types';
import { getCardOwnName } from '@apps/runway/utils/bankSharing';

/** The name of the card or account a waiting emailed purchase is on when its bank has stopped sharing it, else null. */
export function useNotSharedWait(
  purchase: Pick<OpenPurchase, 'emailWaiting' | 'accountId' | 'paidByCardId'>,
) {
  const notShared = useAppSelector(selectNotSharedSides);
  const cards = useAppSelector(selectAllCards);
  const accounts = useAppSelector((state) => state.runway.accounts);
  const side = getSideKey(purchase);
  if (purchase.emailWaiting !== true || side === null || !notShared.has(side))
    return null;
  const card = cards.find((entry) => entry.id === purchase.paidByCardId);
  if (card) return getCardOwnName(card, cards);
  return (
    accounts.find((entry) => entry.id === purchase.accountId)?.name ?? null
  );
}
