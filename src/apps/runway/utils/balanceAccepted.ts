import { hashText } from '@apps/runway/engine/fingerprint';

const KEY_PREFIX = 'runway-balance-accepted';

const keyFor = (uid: string, accountId: string) =>
  `${KEY_PREFIX}:${hashText(`${uid}:${accountId}`)}`;

const stampFor = (balanceCents: number, gapCents: number) =>
  hashText(`${balanceCents}:${gapCents}`);

/** Whether the person chose to use this account's balance as it is, for this balance and this gap; kept on this device only, as digests so no amount is stored. */
export function isBalanceAccepted(
  uid: string,
  accountId: string,
  balanceCents: number,
  gapCents: number,
): boolean {
  try {
    const kept = localStorage.getItem(keyFor(uid, accountId));
    return (
      kept !== null &&
      kept.split(',').includes(stampFor(balanceCents, gapCents))
    );
  } catch {
    return false;
  }
}

/** Keeps the choice for each way a screen measures the gap (an account's sheet and its row count it differently), or forgets it with null. */
export function setBalanceAccepted(
  uid: string,
  accountId: string,
  accepted: { balanceCents: number; gapCents: number[] } | null,
): void {
  try {
    if (accepted === null) {
      localStorage.removeItem(keyFor(uid, accountId));
      return;
    }
    localStorage.setItem(
      keyFor(uid, accountId),
      accepted.gapCents
        .map((gap) => stampFor(accepted.balanceCents, gap))
        .join(','),
    );
  } catch {
    // Storage is unavailable, so the notice simply stays.
  }
}
