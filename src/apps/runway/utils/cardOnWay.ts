import type { Cents } from '@apps/runway/types';

/** What the person has sent and not yet left their account, when it covers all the card leads with as waiting; null otherwise. */
export const getAllOnItsWayCents = (
  toPayCents: Cents,
  waiting: readonly { hasLeft: boolean; payment: { amountCents: Cents } }[],
): Cents | null => {
  const sentCents = waiting
    .filter((entry) => !entry.hasLeft)
    .reduce((sum, entry) => sum + entry.payment.amountCents, 0);
  return toPayCents > 0 && sentCents >= toPayCents ? sentCents : null;
};
