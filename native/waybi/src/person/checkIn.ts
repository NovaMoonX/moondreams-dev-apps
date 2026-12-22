import { CallableError, callFunction } from '@/lib/firebase/callable';

// **Ask to check in** on a person's page (#1679): `askWaybiCheckIn` records the ask and sends the person a push; only
// their own tap shares anything (functions/src/apps/waybi/checkInCallables.ts). A refusal carries its reason in
// `details.reason`.

/** The server takes one ask from the same person to the same person this often. */
export const ASK_GAP_MS = 10 * 60 * 1000;

/** Asks `to` how they are. `delivered` is false when no phone of theirs could hear the push. */
export const askToCheckIn = (to: string) => callFunction<{ delivered: boolean }>('askWaybiCheckIn', { to });

/** What the asker reads after the ask went through. */
export function askedLine(name: string | null, delivered: boolean): string {
  const who = name ?? 'them';
  if (!delivered) return `Asked ${who}, but their phone can't get Waybi's messages yet, so they may not see it.`;
  return `Asked ${who} to check in. Only their tap shares anything.`;
}

/**
 * The plain line for a refusal the server gave a reason for, or null for anything else (shown through `useShowError`).
 * The server allows one ask per person every 10 minutes and at most 3 asks an hour reaching one person.
 */
export function refusalLine(error: unknown, name: string | null): string | null {
  if (!(error instanceof CallableError)) return null;
  const who = name ?? 'them';
  switch (error.details?.reason) {
    case 'tooSoon':
      return `You asked ${who} in the last 10 minutes. You can ask again after that.`;
    case 'tooManyAsks':
      return `${name ? `${name} has` : 'They have'} been asked as many times as Waybi allows in an hour. Try again later.`;
    case 'notConnected':
      return 'You can ask only someone who shares a circle with you, or who shares with you one to one.';
    default:
      return null;
  }
}

/** The plain line for any other failure, worded for what went wrong rather than always blaming the connection. */
export function askFailedLine(error: unknown, name: string | null): string {
  const who = name ?? 'them';
  const code = error instanceof CallableError ? error.code : null;
  if (code === 'functions/unauthenticated') return `Couldn't ask ${who}: you're signed out. Sign in again, then try.`;
  if (code === 'functions/invalid-argument')
    return `Couldn't ask ${who}: Waybi couldn't tell who to ask. Close this page, open ${who} again and try.`;
  return `Couldn't ask ${who} to check in. Check your connection, then try again.`;
}
