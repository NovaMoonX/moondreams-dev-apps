import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

// Whether the person was told, on this phone, that people can see when they look (LookedTold.tsx). Kept per account:
// someone else signing in on the same phone is told too. Null until the phone's answer is read.

const keyFor = (uid: string) => `waybi:looked-told:${uid}`;

const told = new Map<string, boolean>();
const asked = new Set<string>();
const listeners = new Set<() => void>();

function set(uid: string, value: boolean) {
  if (told.get(uid) === value) return;
  told.set(uid, value);
  listeners.forEach((listener) => listener());
}

function read(uid: string) {
  if (asked.has(uid)) return;
  asked.add(uid);
  AsyncStorage.getItem(keyFor(uid))
    .then((value) => {
      if (!told.has(uid)) set(uid, value === 'true');
    })
    .catch((error: unknown) => {
      // Told once more: harmless, and better than counting looks nobody was told about.
      console.warn('Waybi could not read whether looking was explained', error);
      if (!told.has(uid)) set(uid, false);
    });
}

export function markTold(uid: string) {
  set(uid, true);
  AsyncStorage.setItem(keyFor(uid), 'true').catch((error: unknown) => {
    console.warn('Waybi could not remember that looking was explained', error);
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTold(uid: string | null): boolean | null {
  return useSyncExternalStore(subscribe, () => {
    if (uid === null) return null;
    read(uid);
    return told.get(uid) ?? null;
  });
}
