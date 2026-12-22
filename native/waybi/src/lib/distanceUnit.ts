import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { DEFAULT_DISTANCE_UNIT, type DistanceUnit } from './distance';

// The person's distance unit on this phone (owner, Dec 22: miles by default, kilometers as a setting). The settings
// switch itself belongs to the Live lane (lane notes); it calls setDistanceUnit, and every screen reading
// useDistanceUnit changes with it.

const KEY = 'waybi:distance-unit';

let unit: DistanceUnit = DEFAULT_DISTANCE_UNIT;
const listeners = new Set<() => void>();

function set(value: DistanceUnit) {
  if (unit === value) return;
  unit = value;
  listeners.forEach((listener) => listener());
}

AsyncStorage.getItem(KEY)
  .then((value) => {
    if (value === 'km' || value === 'mi') set(value);
  })
  .catch((error) => {
    // Unreadable storage keeps miles, the default.
    console.warn('Waybi could not read the distance unit', error);
  });

export function setDistanceUnit(value: DistanceUnit) {
  set(value);
  AsyncStorage.setItem(KEY, value).catch((error) => {
    console.warn('Waybi could not save the distance unit', error);
  });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useDistanceUnit = (): DistanceUnit =>
  useSyncExternalStore(subscribe, () => unit);
