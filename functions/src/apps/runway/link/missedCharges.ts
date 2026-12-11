import { findEmailTwins, type TwinPurchase } from '../engine/emailTwins.js';
import type { NormalizedTransaction } from './provider.js';
import { purchaseIdFor, type Target } from './syncPlan.js';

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
 * The bank's listed charges to bring in because a waiting emailed purchase is one of them: never stored, on a shared
 * account, dated on or after the link's own day in the person's zone, and the email's one clear match (or part of its
 * split) once the stored charges are weighed too, so a new charge never turns a clear match ambiguous.
 * "Never stored" means no document: a charge the person removed can come back, but only to merge with its email.
 */
export function pickMissedCharges(input: {
  transactions: readonly NormalizedTransaction[];
  targets: ReadonlyMap<string, Target>;
  keyOf: (providerTransactionId: string) => string;
  /** Ids of the purchases already stored, whether or not they could be opened. */
  storedIds: ReadonlySet<string>;
  /** The day the link was made, in the person's zone, as UTC midnight. */
  linkDay: number;
  waitingEmails: readonly TwinPurchase[];
}): NormalizedTransaction[] {
  const { targets, keyOf, storedIds, waitingEmails, linkDay } = input;
  if (waitingEmails.length === 0) return [];
  const listed = input.transactions.flatMap((tx) => {
    const target = targets.get(tx.providerAccountId);
    const ownId = purchaseIdFor(keyOf(tx.providerTransactionId));
    const pendingId =
      tx.pendingTransactionId === null
        ? null
        : purchaseIdFor(keyOf(tx.pendingTransactionId));
    const storedId = storedIds.has(ownId)
      ? ownId
      : pendingId !== null && storedIds.has(pendingId)
        ? pendingId
        : null;
    return target
      ? [
          {
            tx,
            isStored: storedId !== null,
            twin: toTwinPurchase(tx, storedId ?? ownId, target),
          },
        ]
      : [];
  });
  const missing = listed.filter(
    ({ tx, isStored }) => !isStored && tx.date >= linkDay,
  );
  if (missing.length === 0) return [];
  const twins = findEmailTwins([
    ...waitingEmails,
    ...listed.map(({ twin }) => twin),
  ]);
  const wanted = new Set([
    ...twins.clear.values(),
    ...[...twins.split.values()].flat(),
  ]);
  return missing.filter(({ twin }) => wanted.has(twin.id)).map(({ tx }) => tx);
}
