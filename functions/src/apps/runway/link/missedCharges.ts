import { findEmailTwins, type TwinPurchase } from '../engine/emailTwins.js';
import type { NormalizedTransaction } from './provider.js';
import { purchaseIdFor, type Target } from './syncPlan.js';

const DAY_MS = 86_400_000;

/** The bank's last days of history a missed-charge check reads. */
export const MISSED_CHECK_DAYS = 90;

/** A charge as a sync would store it, in the shape the email matcher judges. */
const toTwinPurchase = (
  tx: NormalizedTransaction,
  id: string,
  target: Target,
): TwinPurchase => ({
  id,
  date: tx.date,
  source: 'link',
  amountCents: tx.amountCents,
  accountId: target.accountId,
  paidByCardId: target.cardId,
  emailWaiting: null,
  notSameAs: null,
  pairedWithId: null,
  merchant: tx.merchant,
  label: null,
  storeEmail: null,
  emailWaitUntil: null,
  status: tx.isPending ? 'pending' : 'posted',
  costRef: null,
  billRef: null,
  needsHome: true,
  assignedBy: null,
});

/**
 * The bank's listed charges to bring in because a waiting emailed purchase may be one of them: never stored, on a
 * shared account, dated on or after the link's own day, and a candidate of some email by the matcher the passes use.
 * Everything else the bank listed is left out.
 */
export function pickMissedCharges(input: {
  transactions: readonly NormalizedTransaction[];
  targets: ReadonlyMap<string, Target>;
  keyOf: (providerTransactionId: string) => string;
  /** Ids of the purchases already stored, whether or not they could be opened. */
  storedIds: ReadonlySet<string>;
  linkCreatedAt: number;
  waitingEmails: readonly TwinPurchase[];
}): NormalizedTransaction[] {
  const { targets, keyOf, storedIds, waitingEmails } = input;
  if (waitingEmails.length === 0) return [];
  const linkDay = Math.floor(input.linkCreatedAt / DAY_MS) * DAY_MS;
  const missing = input.transactions.flatMap((tx) => {
    const target = targets.get(tx.providerAccountId);
    const id = purchaseIdFor(keyOf(tx.providerTransactionId));
    const isStored =
      storedIds.has(id) ||
      (tx.pendingTransactionId !== null &&
        storedIds.has(purchaseIdFor(keyOf(tx.pendingTransactionId))));
    return target && tx.date >= linkDay && !isStored
      ? [{ tx, twin: toTwinPurchase(tx, id, target) }]
      : [];
  });
  const wanted = new Set(
    [
      ...findEmailTwins([
        ...waitingEmails,
        ...missing.map(({ twin }) => twin),
      ]).candidates.values(),
    ].flat(),
  );
  return missing.filter(({ twin }) => wanted.has(twin.id)).map(({ tx }) => tx);
}
