import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAuth } from '@react-native-firebase/auth';
import { type Href, router } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';

import { setMyLevel } from '@/data/circles';
import type { SharingLevel } from '@/data/sharing';
import { readPermissions, requiredMissing } from '@/lib/permissions';

// "I only want to see my people" (owner, Dec 23): someone who joins to watch, not to share. It is the one way past
// the location screen: picked on the location ask or on the missing-location screen, it sets each of their circles
// to Hidden (and new ones as they join or start them), and the map and Sharing show a calm note with a way to start
// sharing instead of the warning.
//
// Kept per account on this phone, as a mode:
// - 'watching': chose to only watch; the calm note shows.
// - 'started': was watching, then picked a level that needs location (owner, Dec 23: "the banner is useful for when a
//   user changes from this setting to one which requires their location"). Waybi asks for location then; if they
//   don't give it, the warning and the other notices nudge, and the blocking screen stays out of the way.
// Giving Waybi everything it needs clears it, so a later loss of location is treated like anyone else's.

export type WatchMode = 'watching' | 'started';

const keyFor = (uid: string) => `waybi:watch-only:${uid}`;
let current: { uid: string; mode: WatchMode | null } | null = null;
const listeners = new Set<() => void>();

function publish(uid: string, mode: WatchMode | null) {
  current = { uid, mode };
  listeners.forEach((listener) => listener());
}

const parse = (value: string | null): WatchMode | null =>
  value === 'true' || value === 'watching'
    ? 'watching'
    : value === 'started'
      ? 'started'
      : null;

export async function setWatchMode(mode: WatchMode | null): Promise<void> {
  const uid = getAuth().currentUser?.uid;
  if (!uid) return;
  publish(uid, mode);
  if (mode) await AsyncStorage.setItem(keyFor(uid), mode);
  else await AsyncStorage.removeItem(keyFor(uid));
}

/** This account's mode, for code outside a screen (null when nobody is signed in or they never chose to watch). */
export async function readWatchMode(): Promise<WatchMode | null> {
  const uid = getAuth().currentUser?.uid;
  if (!uid) return null;
  if (current?.uid === uid) return current.mode;
  const mode = parse(await AsyncStorage.getItem(keyFor(uid)));
  publish(uid, mode);
  return mode;
}

/** Whether this account only watches right now, for code outside a screen. */
export async function readWatchOnly(): Promise<boolean> {
  return (await readWatchMode()) === 'watching';
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The signed-in account's mode: undefined until read, then the mode or null. */
export function useWatchMode(uid: string | null): WatchMode | null | undefined {
  const snapshot = useSyncExternalStore(subscribe, () => current);
  useEffect(() => {
    if (uid && snapshot?.uid !== uid)
      void readWatchMode().catch(() => undefined);
  }, [uid, snapshot]);
  if (uid === null) return null;
  return snapshot?.uid === uid ? snapshot.mode : undefined;
}

/** Whether the signed-in account only watches right now; false until read. */
export function useWatchOnly(uid: string | null): boolean {
  return useWatchMode(uid) === 'watching';
}

/** "I only want to see my people": every circle they're in sees them as Hidden from now on. */
export async function chooseWatchOnly(
  uid: string | null,
  cids: string[] | null,
): Promise<void> {
  await setWatchMode('watching');
  if (uid)
    await Promise.all(
      (cids ?? []).map((cid) => setMyLevel(uid, cid, 'nothing')),
    );
}

/**
 * After someone picks what a circle sees: a watcher who picks anything but Hidden has started sharing, so Waybi asks
 * for location there and then (and only then), coming back to `back`. Turning it down leaves the warning on the map
 * and Sharing as the nudge.
 */
export async function afterLevelPicked(
  level: SharingLevel,
  back: string,
): Promise<void> {
  if (level === 'nothing' || (await readWatchMode()) !== 'watching') return;
  await setWatchMode('started');
  if (requiredMissing(await readPermissions()))
    router.push({ pathname: '/location-ask', params: { next: back } } as Href);
}
