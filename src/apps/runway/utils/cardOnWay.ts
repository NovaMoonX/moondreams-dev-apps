import { getCardToPayCents } from '@apps/runway/store/selectors/cardPendingSelectors';
import type { Cents } from '@apps/runway/types';

/** What the person has sent and not yet left their account, when it covers all the card leads with as waiting; null otherwise. */
export const getAllOnItsWayCents = (
  reserveCents: Cents,
  pendingCents: Cents,
  waiting: readonly { hasLeft: boolean; payment: { amountCents: Cents } }[],
): Cents | null => {
  const toPayCents = getCardToPayCents(reserveCents, pendingCents);
  const sentCents = waiting
    .filter((entry) => !entry.hasLeft)
    .reduce((sum, entry) => sum + entry.payment.amountCents, 0);
  return toPayCents > 0 && sentCents >= toPayCents ? sentCents : null;
};
