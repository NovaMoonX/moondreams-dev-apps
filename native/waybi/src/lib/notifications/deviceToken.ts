import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import {
  getDatabase,
  ref,
  remove,
  serverTimestamp,
  set,
} from '@react-native-firebase/database';
import {
  getMessaging,
  getToken,
  onTokenRefresh,
} from '@react-native-firebase/messaging';
import * as Crypto from 'expo-crypto';
import { useEffect } from 'react';
import { Platform } from 'react-native';

// Where Waybi's push messages reach this phone (#1606): its FCM token at `waybi/devices/{uid}/{installId}`, one row
// per install, so a refreshed token replaces the old one and other Moondreams Dev apps' web tokens (Firestore
// `userDevices`) never mix with Waybi's. The server's `claimWaybiDevice` takes an install off any other account that
// had it, and signing out removes this phone's row first (`forgetThisDevice`). Whether a message shows at all is the
// notification permission's (the location and notifications asks, #1654); a token is kept either way, and the server
// drops one FCM says is dead.

const INSTALL_KEY = 'waybi:install-id';

async function installId(): Promise<string> {
  const known = await AsyncStorage.getItem(INSTALL_KEY);
  if (known !== null && /^[A-Za-z0-9-]{8,64}$/.test(known)) return known;
  const made = Crypto.randomUUID();
  await AsyncStorage.setItem(INSTALL_KEY, made);
  return made;
}

async function saveToken(uid: string, token: string): Promise<void> {
  const id = await installId();
  await set(ref(getDatabase(), `waybi/devices/${uid}/${id}`), {
    token,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    updatedAt: serverTimestamp(),
  });
}

/** Keeps this phone's token under the signed-in account while it's signed in, and again whenever FCM replaces it. */
export function useDeviceToken(uid: string | null): void {
  useEffect(() => {
    if (uid === null) return;
    let cancelled = false;
    const messaging = getMessaging(getApp());
    getToken(messaging)
      .then((token) => (cancelled ? undefined : saveToken(uid, token)))
      .catch((error) =>
        // On an iPhone this fails until the app has the push capability (a step for the owner, docs/waybi/push-setup.md).
        console.warn(
          'Could not save this phone for push messages; trying again next time Waybi opens',
          error,
        ),
      );
    const unsubscribe = onTokenRefresh(messaging, (token) => {
      saveToken(uid, token).catch((error) =>
        console.warn('Could not save a refreshed push token', error),
      );
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [uid]);
}

/** Before signing out: this phone stops getting the account's push messages. A failure doesn't stop the sign-out. */
export async function forgetThisDevice(): Promise<void> {
  const uid = getAuth(getApp()).currentUser?.uid;
  if (!uid) return;
  try {
    await remove(
      ref(getDatabase(), `waybi/devices/${uid}/${await installId()}`),
    );
  } catch (error) {
    console.warn(
      'Could not take this phone off push messages before signing out',
      error,
    );
  }
}
