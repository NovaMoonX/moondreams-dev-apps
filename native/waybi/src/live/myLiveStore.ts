import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { isNormalSpeedKept, setKeepNormalSpeed } from '../../modules/waybi-tracking';
import { type ClosedCard, type MyLive, staysClosed } from './myLive';

// This phone's own Live as useLiveDriver last worked it out, for the card that says it's slowed (#2088). The card's
// closed mark is kept on this phone only and never sent anywhere. It goes once nothing slows Live, on signing out and
// deleting the account, and with the app. The choice itself is tracking's to keep, since it holds with Waybi closed.

const KEY = 'waybi:live-slowed-closed';

type Store = { live: MyLive | null; closed: ClosedCard | null; isRead: boolean };
let store: Store = { live: null, closed: null, isRead: false };
/** A pretend state for a screens flow (waybi://dev/slowed), development builds only. */
let trial: MyLive | null = null;
const listeners = new Set<() => void>();
const looks = new Set<() => void>();

type Shown = { live: MyLive | null; isClosed: boolean };
let shown: Shown = { live: null, isClosed: true };

function publish(change: Partial<Store>) {
  store = { ...store, ...change };
  const live = trial ?? store.live;
  // Until the phone's answer is read the card stays away, so a closed one never flashes up.
  const isClosed = live === null || !store.isRead || staysClosed(live, store.closed, Date.now());
  if (shown.live === live && shown.isClosed === isClosed) return;
  shown = { live, isClosed };
  listeners.forEach((listener) => listener());
}

AsyncStorage.getItem(KEY)
  .then((text) => publish({ closed: store.closed ?? (JSON.parse(text ?? 'null') as ClosedCard | null), isRead: true }))
  .catch((error: unknown) => {
    // Unreadable: the card shows once more, and nothing else depends on it.
    console.warn('Waybi could not read whether the slowed Live card was closed', error);
    publish({ isRead: true });
  });

const same = (a: MyLive | null, b: MyLive | null) => JSON.stringify(a) === JSON.stringify(b);

/** From useLiveDriver. `isOver` is that nothing slows Live any more, so the next slowdown is told again. */
export function setMyLive(live: MyLive | null, isOver: boolean) {
  if (isOver && store.closed !== null) void forgetClosed();
  publish({ live: same(store.live, live) ? store.live : live });
}

export const useMyLive = (): Shown =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => shown,
  );

export function closeMyLive() {
  const live = trial ?? store.live;
  if (live === null) return;
  const closed: ClosedCard = { battery: live.battery, saver: live.saver, isKept: live.isKept, atMs: Date.now() };
  publish({ closed });
  AsyncStorage.setItem(KEY, JSON.stringify(closed)).catch((error: unknown) =>
    console.warn('Waybi could not remember that the slowed Live card was closed', error),
  );
}

function forgetClosed(): Promise<void> {
  publish({ closed: null });
  return AsyncStorage.removeItem(KEY).catch(() => undefined);
}

/** Signing out: neither the closed mark nor the choice goes to the next person on this phone. */
export async function forgetMyLive(): Promise<void> {
  await forgetClosed();
  if (isNormalSpeedKept()) await setKeepNormalSpeed(false).catch(() => undefined);
}

/** Looks at the battery and the choice again now (useLiveDriver). */
export function onLook(look: () => void) {
  looks.add(look);
  return () => {
    looks.delete(look);
  };
}

/** Throws when tracking can't keep the choice, so nothing says normal speed that isn't so. */
export async function chooseNormalSpeed(on: boolean) {
  if (trial) {
    setTrialMyLive({ ...trial, isKept: on, canKeep: !on });
    return;
  }
  await setKeepNormalSpeed(on);
  looks.forEach((look) => look());
}

export function setTrialMyLive(next: MyLive | null) {
  trial = next;
  // A pretend state is always told, whatever was closed before it.
  publish({ closed: null });
}
