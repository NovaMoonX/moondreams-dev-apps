import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp } from '@react-native-firebase/app';
import { getAuth, reload } from '@react-native-firebase/auth';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import {
  deletionRan,
  isAccountGoneCode,
  isAlreadySignedOutCode,
  oneAtATime,
  isRecheckDue,
  type SeenDeletion,
} from '@/account/accountGone';
import { useAuth } from '@/auth/AuthProvider';
import { signOut } from '@/auth/signIn';
import { watchPendingDeletion } from '@/data/accountDeletion';
import { type ShowError, useShowError } from '@/debug/DebugDetails';
import { clearReports } from '@/reports/outbox';
import { forgetPlaceIdeasChoice } from '@/places/suggestionsStore';

// Signs the phone out once its Waybi account is gone, on start and on each return to the app (at most once a minute),
// and the moment a deletion request it saw is taken by the sweep. The sign-in screen then says why
// (`useAccountDeletedNotice`). The request is remembered on the phone, so a phone that was closed while the sweep
// ran still knows on its next start, including for someone whose sign-in is kept for the site's other apps.

const seenKey = (uid: string) => `waybi:deletion-seen:${uid}`;

// Whether the sign-in screen says the account was deleted; cleared at the next sign-in.
let deletedNotice = false;
const listeners = new Set<() => void>();
function setDeletedNotice(value: boolean) {
  if (deletedNotice === value) return;
  deletedNotice = value;
  listeners.forEach((listener) => listener());
}

/** True on the sign-in screen after the phone found its account deleted. */
export function useAccountDeletedNotice(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => deletedNotice,
  );
}

// Which account's first "is it still there?" check has come back this run. The map waits for it, so a cold start
// into a deleted account signs out before the map exists, instead of pulling the map down while it is still starting
// (MapLibre crashed doing that, CI on #1764).
let checkedUid: string | null = null;
const checkedListeners = new Set<() => void>();
function setCheckedUid(uid: string) {
  if (checkedUid === uid) return;
  checkedUid = uid;
  checkedListeners.forEach((listener) => listener());
}

/** True once this run's first account check for `uid` came back with the account there, or couldn't tell. */
export function useAccountCheckSettled(uid: string | null): boolean {
  const current = useSyncExternalStore(
    (listener) => {
      checkedListeners.add(listener);
      return () => {
        checkedListeners.delete(listener);
      };
    },
    () => checkedUid,
  );
  return uid !== null && current === uid;
}

let cancelTappedAt: number | null = null;
/** Called as **Cancel deletion** is tapped, so the request vanishing just after isn't read as the sweep. */
export function noteCancelTapped() {
  cancelTappedAt = Date.now();
}

// Both checks can find the account gone on the same cold start; the second waits for the first sign-out.
const signOutOnce = oneAtATime(() => signOut());

/** Signs out an account the phone found deleted; the sign-in screen says why. */
export async function signOutDeletedAccount(uid: string, showError: ShowError) {
  setDeletedNotice(true);
  AsyncStorage.removeItem(seenKey(uid)).catch((error) => console.warn('Waybi could not forget a deletion', error));
  clearReports(uid).catch((error) => console.warn('Waybi could not forget the reports waiting on this phone', error));
  forgetPlaceIdeasChoice(uid).catch(() => undefined);
  await signOutOnce().catch((error) => {
    if (isAlreadySignedOutCode((error as { code?: string }).code)) return;
    showError("Your Waybi account was deleted, but Waybi couldn't sign you out. Close and reopen the app.", error);
  });
}

export function useAccountGone() {
  const { user } = useAuth();
  const showError = useShowError();
  const uid = user?.uid ?? null;
  const lastCheckedAt = useRef<number | null>(null);

  // A new sign-in clears the line, and checks again from scratch.
  useEffect(() => {
    if (uid === null) return;
    setDeletedNotice(false);
    lastCheckedAt.current = null;
  }, [uid]);

  // On start and on every return to the app: is the sign-in account still there?
  useEffect(() => {
    if (uid === null) return undefined;
    const check = () => {
      const current = getAuth(getApp()).currentUser;
      if (!current || current.uid !== uid) return;
      const now = Date.now();
      if (!isRecheckDue(lastCheckedAt.current, now)) return;
      lastCheckedAt.current = now;
      reload(current)
        .then(() => setCheckedUid(uid))
        .catch((error) => {
          // Gone: sign out, and the map never starts. Offline and every other failure: the map may start, and the
          // next return to the app asks again.
          if (isAccountGoneCode((error as { code?: string }).code)) signOutDeletedAccount(uid, showError);
          else setCheckedUid(uid);
        });
    };
    check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => subscription.remove();
  }, [uid, showError]);

  // The request this phone last saw, against what the database holds now.
  useEffect(() => {
    if (uid === null) return undefined;
    let seen: SeenDeletion | null = null;
    let loaded = false;
    let latest: SeenDeletion | null | undefined;
    let stopped = false;
    const decide = (current: SeenDeletion | null) => {
      if (deletionRan(seen, current, Date.now(), cancelTappedAt)) {
        signOutDeletedAccount(uid, showError);
        return;
      }
      seen = current;
      const write = current
        ? AsyncStorage.setItem(seenKey(uid), JSON.stringify(current))
        : AsyncStorage.removeItem(seenKey(uid));
      write.catch((error) => console.warn('Waybi could not remember the deletion request', error));
    };
    AsyncStorage.getItem(seenKey(uid))
      .then((stored) => {
        const parsed = stored ? (JSON.parse(stored) as SeenDeletion) : null;
        if (typeof parsed?.deleteAt === 'number') seen = parsed;
      })
      .catch((error) => console.warn('Waybi could not read the deletion request it saw', error))
      .finally(() => {
        loaded = true;
        if (!stopped && latest !== undefined) decide(latest);
      });
    const stop = watchPendingDeletion(
      uid,
      (pending) => {
        const current = pending ? { deleteAt: pending.deleteAt, startedAt: pending.startedAt } : null;
        if (loaded) decide(current);
        else latest = current;
      },
      // Home and **Your account** watch the same request and show this failure through useShowError.
      (error) => console.warn('Waybi could not watch the deletion request', error),
    );
    return () => {
      stopped = true;
      stop();
    };
  }, [uid, showError]);
}
