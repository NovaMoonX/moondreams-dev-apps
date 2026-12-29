import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { type KnownCircles, type KnownState, leavingCircle } from './knownCircles';

// The phone's one copy of ./knownCircles, for the account signed in now.

const storageKey = (uid: string) => `waybi.knownCircles.${uid}`;
const EMPTY: KnownState = { known: {}, leaving: [] };

let owner: string | null = null;
let state: KnownState = EMPTY;
let loading: Promise<void> | null = null;
let loadedFor: string | null = null;
const listeners = new Set<() => void>();

function change(next: KnownState) {
  state = next;
  listeners.forEach((listener) => listener());
}

/** Reads the saved copy once per account. A phone that can't read it starts over, and tells nobody anything. */
export function loadKnownCircles(uid: string): Promise<void> {
  if (owner === uid && loading) return loading;
  owner = uid;
  state = EMPTY;
  const reading = AsyncStorage.getItem(storageKey(uid))
    .then((saved): KnownCircles => (saved ? (JSON.parse(saved) as KnownCircles) : {}))
    .catch((): KnownCircles => ({}))
    .then((known) => {
      if (owner !== uid) return;
      loadedFor = uid;
      change({ known, leaving: [] });
    });
  loading = reading;
  return reading;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** What this phone remembers for the account, or null until it has been read. */
export const useKnownCircles = (uid: string) => useSyncExternalStore(subscribe, () => (loadedFor === uid ? state : null));

export async function saveKnownCircles(uid: string, next: KnownState) {
  if (loadedFor !== uid || next === state) return;
  change(next);
  await AsyncStorage.setItem(storageKey(uid), JSON.stringify(next.known)).catch((error) =>
    console.warn("Waybi couldn't remember your circles on this phone", error),
  );
}

/** Before leaving a circle from this phone, so its going isn't taken for being removed. */
export async function forgetKnownCircle(uid: string, cid: string) {
  await loadKnownCircles(uid);
  await saveKnownCircles(uid, leavingCircle(state, cid));
}

/** On sign-out, so no circle's name stays on the phone. */
export async function clearKnownCircles(uid: string) {
  if (owner === uid) {
    owner = null;
    loadedFor = null;
    loading = null;
    change(EMPTY);
  }
  await AsyncStorage.removeItem(storageKey(uid)).catch(() => undefined);
}
