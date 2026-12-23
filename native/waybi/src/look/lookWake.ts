import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { getMessaging, type RemoteMessage, setBackgroundMessageHandler } from '@react-native-firebase/messaging';

import { isTrackingAvailable, setTrackingLive } from '../../modules/waybi-tracking';
import { readLookWake } from './lookModel';

// The two things a Look now push does on the phone (#1784):
// 1. Its data part (only for Always allow, where nobody taps first) turns Live on until the Look ends, also with Waybi
//    in the background or closed: Android runs `setBackgroundMessageHandler` without opening the app, and an iPhone
//    wakes the app for it (the server marks it content-available). When the app is open, the Live driver also reads the
//    Look from the database (src/live/useLiveDriver.ts), so the two agree.
// 2. A tap on a Look notification opens its screen (src/look/useLookPushes.ts).
// This file loads from index.js before the app, so it imports nothing that draws.

export function wake(message: RemoteMessage): Promise<void> {
  const until = readLookWake(message.data, getAuth(getApp()).currentUser?.uid ?? null, Date.now());
  if (until === null || !isTrackingAvailable) return Promise.resolve();
  return setTrackingLive('ON', until).catch((error: unknown) => console.warn('Look: tracking refused Live', error));
}

/** Called once, from index.js, before the app draws: Android needs the handler set before any message arrives. */
export function listenForLookWakes(): void {
  setBackgroundMessageHandler(getMessaging(getApp()), wake);
}
