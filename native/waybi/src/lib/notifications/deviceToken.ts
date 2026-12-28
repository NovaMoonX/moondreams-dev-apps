import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { getDatabase, ref, remove, serverTimestamp, set } from '@react-native-firebase/database';
import { getId, getInstallations } from '@react-native-firebase/installations';
import { getMessaging, getToken, onTokenRefresh } from '@react-native-firebase/messaging';
import * as Application from 'expo-application';
import { useEffect } from 'react';
import { Platform } from 'react-native';

// Where Waybi's push messages reach this phone (#1606): its FCM token at `waybi/devices/{uid}/{installId}`, one row per
// install, so a refreshed token replaces the old one, and the web apps' tokens (Firestore `userDevices`) never mix with
// Waybi's. The install id is Firebase's own (Installations), which a backup restored onto a new phone doesn't copy, so
// two phones never share a row. The server's `claimWaybiDevice` takes an install off any other account that had it, and
// signing out removes this phone's row first (`forgetThisDevice`). Whether a message shows at all is the notification
// permission's (#1654); a token is kept either way, and the server drops one FCM says is dead.

/** The last try to save this phone for push messages, for debug viewers (why pushes don't arrive, owner rule #1640). */
export const PUSH_STATUS_KEY = 'waybi:push-status';

async function noteStatus(status: { ok: boolean; atMs: number; reason?: string }): Promise<void> {
  await AsyncStorage.setItem(PUSH_STATUS_KEY, JSON.stringify(status)).catch(() => undefined);
}

const reasonOf = (error: unknown) =>
  error instanceof Error ? `${(error as { code?: string }).code ?? 'error'}: ${error.message}` : String(error);

async function saveToken(uid: string, token: string): Promise<void> {
  const id = await getId(getInstallations(getApp()));
  await set(ref(getDatabase(), `waybi/devices/${uid}/${id}`), {
    token,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    // This phone's Waybi version, read only by you and the server: the server sends a check only a version that can
    // answer it understands (Nova, Dec 28: "Yes to all", the location-stopped notifications, functions quietPhones.ts).
    ...(Application.nativeApplicationVersion ? { appVersion: Application.nativeApplicationVersion } : {}),
    updatedAt: serverTimestamp(),
  });
  await noteStatus({ ok: true, atMs: Date.now() });
}

function saveFailed(error: unknown): void {
  // On an iPhone getToken fails ("unregistered") until the app has the push capability (docs/waybi/push-setup.md).
  console.warn('Could not save this phone for push messages; trying again next time Waybi opens', error);
  void noteStatus({ ok: false, atMs: Date.now(), reason: reasonOf(error) });
}

/** Keeps this phone's token under the signed-in account while it's signed in, and again whenever FCM replaces it. */
export function useDeviceToken(uid: string | null): void {
  useEffect(() => {
    if (uid === null) return;
    let cancelled = false;
    const messaging = getMessaging(getApp());
    getToken(messaging)
      .then((token) => (cancelled ? undefined : saveToken(uid, token)))
      .catch(saveFailed);
    const unsubscribe = onTokenRefresh(messaging, (token) => {
      if (!cancelled) saveToken(uid, token).catch(saveFailed);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [uid]);
}

/** How long signing out waits for the row to go: offline the write never settles, and the server's claim cleans up. */
const FORGET_WAIT_MS = 2500;

/** Before signing out: this phone stops getting the account's push messages. Never stops or holds up the sign-out. */
export async function forgetThisDevice(): Promise<void> {
  const uid = getAuth(getApp()).currentUser?.uid;
  if (!uid) return;
  const removing = (async () => {
    const id = await getId(getInstallations(getApp()));
    await remove(ref(getDatabase(), `waybi/devices/${uid}/${id}`));
  })().catch((error) => console.warn('Could not take this phone off push messages before signing out', error));
  await Promise.race([removing, new Promise((resolve) => setTimeout(resolve, FORGET_WAIT_MS))]);
}
