import { areSameBank } from '@apps/runway/engine/accounts';
import { getTransferCode } from '@apps/runway/engine/transferCodes';
import type { DateOnly, MoveRoute, OpenAccount } from '@apps/runway/types';

/** The memo code a bank transfer for one card's due day carries on a route; null between two banks, where a transfer takes no memo. */
export const getCardMoveCode = (
  cardId: string,
  dueOn: DateOnly,
  route: MoveRoute,
  accounts: readonly Pick<OpenAccount, 'id' | 'institution'>[],
): string | null =>
  areSameBank(accounts, route.fromAccountId, route.toAccountId)
    ? getTransferCode(
        `card:${cardId}:${dueOn}`,
        route.fromAccountId,
        route.toAccountId,
      )
    : null;
