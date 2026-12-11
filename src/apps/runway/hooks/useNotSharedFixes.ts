import { useAppSelector } from '@/store';
import { LINK_WORDS } from '@apps/runway/constants';
import { selectNotSharedSides } from '@apps/runway/store/selectors/bankSharingSelectors';
import {
  selectAccounts,
  selectAllCards,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getCardOwnName } from '@apps/runway/utils/bankSharing';

export interface NotSharedFix {
  kind: 'card' | 'account';
  id: string;
  bankName: string;
  name: string;
}

/** The open cards and accounts the bank has stopped sharing, each with the words Things to fix names it by. */
export function useNotSharedFixes(): NotSharedFix[] {
  const notShared = useAppSelector(selectNotSharedSides);
  const cards = useAppSelector(selectAllCards);
  const accounts = useAppSelector(selectAccounts);
  const links = useAppSelector((state) => state.runway.links);
  const bankOf = (linkId: string | null) =>
    links.find((link) => link.id === linkId)?.institutionName ||
    LINK_WORDS.yourBank;
  return [
    ...cards
      .filter((card) => card.archivedAt === null)
      .filter((card) => notShared.has(`card:${card.id}`))
      .map((card) => ({
        kind: 'card' as const,
        id: card.id,
        bankName: bankOf(card.linkId),
        name: getCardOwnName(card, cards),
      })),
    ...accounts
      .filter((account) => notShared.has(`account:${account.id}`))
      .map((account) => ({
        kind: 'account' as const,
        id: account.id,
        bankName: bankOf(account.linkId),
        name: account.name,
      })),
  ];
}
