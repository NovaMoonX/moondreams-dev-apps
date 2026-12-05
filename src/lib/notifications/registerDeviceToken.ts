import {
  arrayRemove,
  arrayUnion,
  doc,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';

const tokenKey = (uid: string) => `push-token:${uid}`;

/** The token this device registered for the person, kept so signing out can take it off their account without first asking the browser's push service for it, which may not answer. */
export function readRememberedToken(uid: string): string | null {
  try {
    return localStorage.getItem(tokenKey(uid));
  } catch {
    return null;
  }
}

function rememberToken(uid: string, token: string) {
  try {
    localStorage.setItem(tokenKey(uid), token);
  } catch {
    // Without storage, signing out asks the browser for the token instead.
  }
}

function forgetToken(uid: string) {
  try {
    localStorage.removeItem(tokenKey(uid));
  } catch {
    // Nothing was kept to forget.
  }
}

/** Adds an FCM device token to `userDevices/{uid}.fcmTokens`, deduped by Firestore's `arrayUnion`. The token is remembered first, so a write that lands later is still one sign-out can undo. */
export async function registerDeviceToken(
  uid: string,
  token: string,
): Promise<void> {
  rememberToken(uid, token);
  await setDoc(
    doc(db, 'userDevices', uid),
    { uid, fcmTokens: arrayUnion(token), updatedAt: Date.now() },
    { merge: true },
  );
}

/** Removes one device's FCM token from `userDevices/{uid}.fcmTokens`, and from the legacy `users/{uid}.fcmTokens` until that list is emptied, so pushes stop going to it. */
export async function unregisterDeviceToken(
  uid: string,
  token: string,
): Promise<void> {
  const legacy = updateDoc(doc(db, 'users', uid), {
    fcmTokens: arrayRemove(token),
  }).catch(() => undefined);
  await setDoc(
    doc(db, 'userDevices', uid),
    { uid, fcmTokens: arrayRemove(token), updatedAt: Date.now() },
    { merge: true },
  );
  await legacy;
  forgetToken(uid);
}
