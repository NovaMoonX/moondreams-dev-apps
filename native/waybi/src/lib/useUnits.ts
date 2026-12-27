import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { DEFAULT_UNITS, type Units } from '@/lib/units';
import { createUnitsStore } from '@/lib/unitsStore';

// Miles or kilometers, as this person chose on Your account, kept on the phone. One store for the app
// (src/lib/unitsStore.ts), so a change on Your account reaches every screen that reads it.

const store = createUnitsStore(AsyncStorage, DEFAULT_UNITS, (error) => {
  // Distances show in miles until the next launch reads the choice; nothing else depends on it.
  console.warn('Waybi could not read the distance units', error);
});

/** Saves the choice; every screen changes at once, and a failed save only means the old unit after a restart. */
export const setUnits = (value: Units): Promise<void> => store.set(value);

export function useUnits(): Units {
  return useSyncExternalStore(store.subscribe, store.get);
}
