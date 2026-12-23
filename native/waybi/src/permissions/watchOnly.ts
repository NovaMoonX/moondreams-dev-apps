import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAuth } from '@react-native-firebase/auth';
import { useEffect, useSyncExternalStore } from 'react';

// "I only want to see my people" (owner, Dec 23): someone who joins to watch, not to share. Picked on the location
// ask, it skips the ask, sets each of their circles to Hidden (and new ones as they join or start them), and turns the
// map's and Sharing's "can't see you" warning into a calm note with a way to start sharing. Kept per account on this
// phone; taking the location ask's Continue later clears it.

const keyFor = (uid: string) => `waybi:watch-only:${uid}`;
let current: { uid: string; on: boolean } | null = null;
const listeners = new Set<() => void>();

function publish(uid: string, on: boolean) {
  current = { uid, on };
  listeners.forEach((listener) => listener());
}

export async function setWatchOnly(on: boolean): Promise<void> {
  const uid = getAuth().currentUser?.uid;
  if (!uid) return;
  publish(uid, on);
  if (on) await AsyncStorage.setItem(keyFor(uid), 'true');
  else await AsyncStorage.removeItem(keyFor(uid));
}

/** Whether this account only watches, for code outside a screen (null when nobody is signed in). */
export async function readWatchOnly(): Promise<boolean> {
  const uid = getAuth().currentUser?.uid;
  if (!uid) return false;
  if (current?.uid === uid) return current.on;
  const on = (await AsyncStorage.getItem(keyFor(uid))) === 'true';
  publish(uid, on);
  return on;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Whether the signed-in account only watches; false until read. */
export function useWatchOnly(uid: string | null): boolean {
  const snapshot = useSyncExternalStore(subscribe, () => current);
  useEffect(() => {
    if (uid && snapshot?.uid !== uid) void readWatchOnly().catch(() => undefined);
  }, [uid, snapshot]);
  return uid !== null && snapshot?.uid === uid && snapshot.on;
}
