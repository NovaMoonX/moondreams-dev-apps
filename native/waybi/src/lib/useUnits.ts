import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { DEFAULT_UNITS, type Units } from '@/lib/units';

// Miles or kilometres, as this person chose on Your account. Kept on the phone; miles until the phone's answer is read
// and whenever it can't be.

const KEY = 'waybi:units';

let units: Units = DEFAULT_UNITS;
let chosen = false;
const listeners = new Set<() => void>();

function set(value: Units) {
  if (units === value) return;
  units = value;
  listeners.forEach((listener) => listener());
}

AsyncStorage.getItem(KEY)
  .then((value) => {
    if (!chosen && (value === 'imperial' || value === 'metric')) set(value);
  })
  .catch((error) => {
    // Distances show in miles until the next launch reads the choice; nothing else depends on it.
    console.warn('Waybi could not read the distance units', error);
  });

/** Saves the choice; the screen changes at once, and a failed save only means miles again after a restart. */
export function setUnits(value: Units): Promise<void> {
  chosen = true;
  set(value);
  return AsyncStorage.setItem(KEY, value);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useUnits(): Units {
  return useSyncExternalStore(subscribe, () => units);
}
