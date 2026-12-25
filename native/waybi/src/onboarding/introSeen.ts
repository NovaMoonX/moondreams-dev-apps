import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

// Whether this phone has been through the welcome intro (src/app/welcome.tsx). Once someone reaches sign-in from it,
// or signs in at all, later sign-outs open on sign-in. null until the phone's answer is read.

export const INTRO_SEEN_KEY = 'waybi:intro-seen';

let seen: boolean | null = null;
const listeners = new Set<() => void>();

function set(value: boolean) {
  if (seen === value) return;
  seen = value;
  listeners.forEach((listener) => listener());
}

AsyncStorage.getItem(INTRO_SEEN_KEY)
  .then((value) => {
    if (seen === null) set(value === 'true');
  })
  .catch((error) => {
    // Unreadable storage shows the intro again: harmless, and better than a splash that never lifts.
    console.warn('Waybi could not read whether the intro was seen', error);
    if (seen === null) set(false);
  });

export function markIntroSeen() {
  set(true);
  AsyncStorage.setItem(INTRO_SEEN_KEY, 'true').catch((error) => {
    // The intro shows once more next time; nothing else depends on it.
    console.warn('Waybi could not remember that the intro was seen', error);
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useIntroSeen(): boolean | null {
  return useSyncExternalStore(subscribe, () => seen);
}
