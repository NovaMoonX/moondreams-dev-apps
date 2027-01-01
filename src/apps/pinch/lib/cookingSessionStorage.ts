import {
  canWriteCookingSession,
  COOKING_SESSION_MAX_AGE_MS,
  getCookingSessionKey,
  parseCookingSnapshot,
  type CookingSnapshot,
} from '@apps/pinch/utils/cookSession';
import { trimHistory, type PepperLine } from '@apps/pinch/utils/pepperHistory';

/** A saved cooking session of this person, dropped from storage when it is too old or not what was written. Browser storage only; a browser without it reads as no session. */
export const readCookingSession = (uid: string, now: number) => {
  try {
    const key = getCookingSessionKey(uid);
    const raw = window.localStorage.getItem(key);
    const snapshot = parseCookingSnapshot(raw, uid, now);
    if (raw !== null && snapshot === null) window.localStorage.removeItem(key);
    return snapshot;
  } catch {
    return null;
  }
};

/** Saves the session unless another screen's is stored; reports whether it is saved for a pick-up. */
export const writeCookingSession = (snapshot: CookingSnapshot) => {
  try {
    const stored = readCookingSession(snapshot.uid, snapshot.savedAt);
    if (!canWriteCookingSession(stored, snapshot.sessionId)) return false;
    window.localStorage.setItem(
      getCookingSessionKey(snapshot.uid),
      JSON.stringify(snapshot),
    );
    return true;
  } catch {
    return false;
  }
};

const getPepperHistoryKey = (uid: string) =>
  `${getCookingSessionKey(uid)}:pepper`;

const isPepperLine = (value: unknown): value is PepperLine =>
  typeof value === 'object' &&
  value !== null &&
  'role' in value &&
  (value.role === 'user' || value.role === 'assistant') &&
  'text' in value &&
  typeof value.text === 'string';

/** What Pepper and the person said so far in a cook that is being picked up; nothing when it is too old, from another plate, or not what was written. */
export const readPepperHistory = (
  uid: string,
  plateKey: string,
  now: number,
): PepperLine[] => {
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(getPepperHistoryKey(uid)) ?? 'null',
    );
    if (typeof parsed !== 'object' || parsed === null) return [];
    const { savedAt, lines, plate } = parsed as {
      savedAt?: unknown;
      lines?: unknown;
      plate?: unknown;
    };
    if (
      plate !== plateKey ||
      typeof savedAt !== 'number' ||
      now - savedAt > COOKING_SESSION_MAX_AGE_MS ||
      !Array.isArray(lines)
    ) {
      return [];
    }
    return trimHistory(lines.filter(isPepperLine));
  } catch {
    return [];
  }
};

export const writePepperHistory = (
  uid: string,
  plateKey: string,
  lines: PepperLine[],
  now: number,
) => {
  try {
    window.localStorage.setItem(
      getPepperHistoryKey(uid),
      JSON.stringify({ savedAt: now, plate: plateKey, lines }),
    );
  } catch {
    // The conversation goes on without a saved copy.
  }
};

/** Removes the saved session, and with `sessionId` only when it is that screen's or none is saved; reports whether it was removed. */
export const clearCookingSession = (uid: string, sessionId?: string) => {
  try {
    if (
      sessionId !== undefined &&
      !canWriteCookingSession(readCookingSession(uid, Date.now()), sessionId)
    ) {
      return false;
    }
    window.localStorage.removeItem(getPepperHistoryKey(uid));
    window.localStorage.removeItem(getCookingSessionKey(uid));
    return true;
  } catch {
    return false;
  }
};
