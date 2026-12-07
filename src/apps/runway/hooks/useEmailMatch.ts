import { useMemo } from 'react';

import { useAppSelector } from '@/store';
import { explainEmailMatch, getSideKey } from '@apps/runway/engine/emailTwins';
import { selectNotSharedSides } from '@apps/runway/store/selectors/bankSharingSelectors';
import { selectAllPurchases } from '@apps/runway/store/selectors/emailSelectors';
import {
  selectAllCards,
  selectIsLinkHistory,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenPurchase } from '@apps/runway/types';
import { getCardOwnName } from '@apps/runway/utils/bankSharing';

/** Why a waiting emailed purchase has not found its bank charge (`explainEmailMatch`), with the card or account it is on named as the person knows it and the sign-in that carries it. Null for anything but a waiting emailed purchase. */
export function useEmailMatch(purchase: OpenPurchase) {
  const purchases = useAppSelector(selectAllPurchases);
  const isLinkHistory = useAppSelector(selectIsLinkHistory);
  const notSharedSides = useAppSelector(selectNotSharedSides);
  const cards = useAppSelector(selectAllCards);
  const accounts = useAppSelector((state) => state.runway.accounts);
  const links = useAppSelector((state) => state.runway.links);
  const isWaiting =
    purchase.source === 'email' && purchase.emailWaiting === true;

  return useMemo(() => {
    if (!isWaiting) return null;
    const card =
      cards.find((entry) => entry.id === (purchase.paidByCardId ?? '')) ?? null;
    const account =
      card === null
        ? (accounts.find((entry) => entry.id === purchase.accountId) ?? null)
        : null;
    const linkId = card?.linkId ?? account?.linkId ?? null;
    const explained = explainEmailMatch(purchase, purchases, {
      isLinkHistory,
      notSharedSides,
    });
    return {
      ...explained,
      closeCharge:
        purchases.find((entry) => entry.id === explained.closeId) ?? null,
      side: getSideKey(purchase),
      sideName:
        card !== null ? getCardOwnName(card, cards) : (account?.name ?? null),
      linkId,
      bankName:
        links.find((link) => link.id === linkId)?.institutionName ?? null,
    };
  }, [
    isWaiting,
    purchase,
    purchases,
    isLinkHistory,
    notSharedSides,
    cards,
    accounts,
    links,
  ]);
}
