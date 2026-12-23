import type { Units } from './units';

// One copy of the distance choice for the whole app, so every screen that reads it changes the moment it changes.
// The storage and the default are passed in (AsyncStorage and DEFAULT_UNITS in the app, fakes in
// scripts/checkUnits.mjs), so the logic runs in Node with nothing but type imports.

type Storage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
};

export const UNITS_KEY = 'waybi:units';

export function createUnitsStore(storage: Storage, fallback: Units, onReadError?: (error: unknown) => void) {
  let units: Units = fallback;
  // A pick made before the phone's saved answer arrives wins over that older answer.
  let picked = false;
  const listeners = new Set<() => void>();

  const change = (value: Units) => {
    if (units === value) return;
    units = value;
    listeners.forEach((listener) => listener());
  };

  // The fallback (miles) until the saved answer is read, and whenever it can't be.
  const loaded = storage
    .getItem(UNITS_KEY)
    .then((value) => {
      if (!picked && (value === 'imperial' || value === 'metric')) change(value);
    })
    .catch((error: unknown) => onReadError?.(error));

  return {
    loaded,
    get: () => units,
    /** Shows the choice at once everywhere, then saves it; a failed save only means the old unit after a restart. */
    set(value: Units): Promise<void> {
      picked = true;
      change(value);
      return storage.setItem(UNITS_KEY, value);
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
