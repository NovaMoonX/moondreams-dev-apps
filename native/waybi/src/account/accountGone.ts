// Whether the signed-in Waybi account still exists. The hourly sweep deletes an account on the server, and an open
// phone hears nothing of it: Firebase keeps the ID token for up to an hour, and someone who uses the site's other apps
// keeps their sign-in, so nothing fails at all (Mac check of #1660). `useAccountGone` asks with the rules below.
// Pure on purpose: `scripts/checks/waybiDeletion.ts` runs them. No imports.

/** How often, at most, the phone asks Firebase whether the account is still there (on start and each return). */
export const RECHECK_EVERY_MS = 60 * 1000;

/** How long after a tap on **Cancel deletion** the request vanishing is read as the cancel, not the sweep. */
export const CANCEL_GRACE_MS = 60 * 1000;

/** The plain line on the sign-in screen after the phone finds the account gone. */
export const ACCOUNT_DELETED_LINE = 'Your Waybi account was deleted.';

/** A reload refused because the sign-in account is gone or turned off: the phone signs out. */
export function isAccountGoneCode(code: string | undefined): boolean {
  return code === 'auth/user-not-found' || code === 'auth/user-disabled';
}

/** True when signing out failed only because nobody is signed in any more: another check got there first. */
export function isAlreadySignedOutCode(code: string | undefined): boolean {
  return code === 'auth/no-current-user';
}

/**
 * Runs `start` once while it is under way: a second call made before it settles gets the same promise. On a cold start
 * both deletion checks can find the account gone at once, and a second sign-out after the first fails (#1660).
 */
export function oneAtATime<T>(start: () => Promise<T>): () => Promise<T> {
  let running: Promise<T> | null = null;
  return () => {
    running ??= start().finally(() => {
      running = null;
    });
    return running;
  };
}

/** True when the last check is a minute old or there has been none. */
export function isRecheckDue(lastCheckedAt: number | null, now: number): boolean {
  return lastCheckedAt === null || now - lastCheckedAt >= RECHECK_EVERY_MS;
}

/** The part of a deletion request these rules read. */
export type SeenDeletion = { deleteAt: number; startedAt: number | null };

/**
 * True when a deletion request this phone saw has gone and the sweep is what took it: it had started, or its day had
 * come, and nobody tapped **Cancel deletion** on this phone just before. A request that goes before its day was
 * cancelled (the sweep never takes one early).
 */
export function deletionRan(
  seen: SeenDeletion | null,
  current: SeenDeletion | null,
  now: number,
  cancelTappedAt: number | null,
): boolean {
  if (seen === null || current !== null) return false;
  if (seen.startedAt !== null) return true;
  if (seen.deleteAt > now) return false;
  return cancelTappedAt === null || now - cancelTappedAt > CANCEL_GRACE_MS;
}
