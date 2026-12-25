import type { DateOnly } from '@apps/runway/types';

/** Where this page load is with its recap: anything that speaks up by itself waits until it is `done`. */
export type RecapStatus = 'pending' | 'open' | 'done';

export interface RecapDecision {
  on: DateOnly;
  at: number;
  why: string[];
}

const store: { status: RecapStatus; pass: string | null } = {
  status: 'pending',
  pass: null,
};
const listeners = new Set<() => void>();

export const readRecapStatus = () => store.status;

export const setRecapStatus = (status: RecapStatus) => {
  if (store.status === status) return;
  store.status = status;
  listeners.forEach((listener) => listener());
};

export const subscribeRecapStatus = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Whose morning this page load has already decided on. */
export const readRecapPass = () => store.pass;

export const keepRecapPass = (pass: string) => {
  store.pass = pass;
};

const toKey = (uid: string) => `runway.recapDecided.${uid}`;

/** What this device last decided about showing the recap; its day is the day Runway was last opened here. */
export const readRecapDecision = (uid: string): RecapDecision | null => {
  try {
    return JSON.parse(localStorage.getItem(toKey(uid)) ?? 'null');
  } catch {
    return null;
  }
};

export const keepRecapDecision = (uid: string, decision: RecapDecision) => {
  try {
    localStorage.setItem(toKey(uid), JSON.stringify(decision));
  } catch {
    // Without storage the cloud's seen day still stops a second showing.
  }
};
