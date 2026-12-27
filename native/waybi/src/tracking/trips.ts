import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Trip } from './runLog';

// The tracking test screen's trips, kept on the phone (no locations: counters and battery only). The newest
// MAX_TRIPS stay; Clear the test data leaves them, since a trip carries its own start.

const KEY = 'waybi:tracking-trips';
const MAX_TRIPS = 100;

const isTrip = (value: unknown): value is Trip =>
  typeof value === 'object' &&
  value != null &&
  typeof (value as Trip).id === 'string' &&
  typeof (value as Trip).start?.atMs === 'number';

/** Newest first. Throws if the phone's storage can't be read. */
export async function loadTrips(): Promise<Trip[]> {
  const text = await AsyncStorage.getItem(KEY);
  if (!text) return [];
  const parsed: unknown = JSON.parse(text);
  return Array.isArray(parsed) ? parsed.filter(isTrip) : [];
}

export async function saveTrips(trips: Trip[]) {
  await AsyncStorage.setItem(KEY, JSON.stringify(trips.slice(0, MAX_TRIPS)));
}
