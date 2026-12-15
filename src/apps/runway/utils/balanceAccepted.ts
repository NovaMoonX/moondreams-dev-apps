import { useSyncExternalStore } from 'react';
import { hashText } from '@apps/runway/engine/fingerprint';

const KEY_PREFIX = 'runway-balance-accepted';
const listeners = new Set<() => void>();

const keyFor = (uid: string, accountId: string) =>
  `${KEY_PREFIX}:${hashText(`${uid}:${accountId}`)}`;

const stampFor = (balanceCents: number, gapCents: number) =>
  hashText(`${balanceCents}:${gapCents}`);

const readKept = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const writeKept = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage is unavailable, so the notice simply stays.
  }
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
};

/** Whether the person chose to use this account's balance as it is, for this balance and this gap, kept current across every screen that asks; stored on this device only, as digests so no amount is kept. */
export function useIsBalanceAccepted(
  uid: string | null,
  accountId: string,
  balanceCents: number | null,
  gapCents: number,
): boolean {
  return useSyncExternalStore(subscribe, () => {
    if (uid === null || balanceCents === null || gapCents <= 0) return false;
    const kept = readKept(keyFor(uid, accountId));
    return (
      kept !== null &&
      kept.split(',').includes(stampFor(balanceCents, gapCents))
    );
  });
}

/** Keeps the choice for each way a screen measures the gap (an account's sheet and its row count it differently), and returns an undo that restores what was kept before, only while this choice is still the one kept. */
export function setBalanceAccepted(
  uid: string,
  accountId: string,
  balanceCents: number,
  gapCents: number[],
): () => void {
  const key = keyFor(uid, accountId);
  const before = readKept(key);
  const written = gapCents.map((gap) => stampFor(balanceCents, gap)).join(',');
  writeKept(key, written);
  return () => {
    if (readKept(key) === written) writeKept(key, before);
  };
}
