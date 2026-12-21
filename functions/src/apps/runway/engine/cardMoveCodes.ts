// Generated from src/apps/runway/engine/cardMoveCodes.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { areSameBank } from './accounts.js';
import { getTransferCode } from './transferCodes.js';
import type { DateOnly, MoveRoute, OpenAccount } from '../runwayTypes.js';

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
