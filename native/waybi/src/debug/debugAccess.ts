import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp } from '@react-native-firebase/app';
import { doc, getDoc, getFirestore } from '@react-native-firebase/firestore';
import { useEffect, useSyncExternalStore } from 'react';

import { useAuth } from '@/auth/AuthProvider';

// Who sees what went wrong beside an error, the same people as on the site (CLAUDE.md "What went wrong, for debug
// viewers"): a development build, the admin, and anyone the admin adds under Debug details on the site's admin
// dashboard (`debugProfiles/{emailLower}` in Firestore, which a person may read only for their own confirmed email).

const ADMIN_EMAIL = 'nova@moondreams.dev';
// The last answer on this phone, so the sign-in screen (nobody signed in yet) and an offline phone still know.
const REMEMBERED_KEY = 'waybi:debug-details';

let remembered: boolean | null = null;
const listeners = new Set<(canSee: boolean) => void>();

function setRemembered(canSee: boolean) {
  if (remembered === canSee) return;
  remembered = canSee;
  listeners.forEach((listener) => listener(canSee));
  AsyncStorage.setItem(REMEMBERED_KEY, String(canSee)).catch(() => {
    // Storage can fail; the next sign-in answers again.
  });
}

AsyncStorage.getItem(REMEMBERED_KEY)
  .then((value) => {
    if (remembered === null && value !== null) setRemembered(value === 'true');
  })
  .catch(() => {});

async function isListed(email: string): Promise<boolean> {
  try {
    const snapshot = await getDoc(doc(getFirestore(getApp()), 'debugProfiles', email.trim().toLowerCase()));
    return snapshot.exists();
  } catch (error) {
    // The rules refuse anyone not on the list (or with an unconfirmed email): that is a no. Offline keeps the last answer.
    if ((error as { code?: string }).code === 'firestore/permission-denied') return false;
    throw error;
  }
}

function subscribe(onChange: () => void): () => void {
  const listener = () => onChange();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether failures show their reason (code, message, trace) on this phone. */
export function useCanSeeDebugDetails(): boolean {
  const { user } = useAuth();
  // Read from the store on every render, so an answer stored between the first render and the subscription isn't
  // missed (review of #1640).
  const canSee = useSyncExternalStore(subscribe, () => __DEV__ || remembered === true);

  const email = user?.email ?? null;
  const emailVerified = user?.emailVerified ?? false;
  useEffect(() => {
    if (!email) return;
    if (emailVerified && email.toLowerCase() === ADMIN_EMAIL) {
      setRemembered(true);
      return;
    }
    let live = true;
    isListed(email)
      .then((listed) => {
        if (live) setRemembered(listed);
      })
      .catch((error) => console.warn('Could not check the debug list; keeping the last answer', error));
    return () => {
      live = false;
    };
  }, [email, emailVerified]);

  return canSee;
}

/**
 * Whether this phone keeps debug-only records (the run log's received part), outside any screen: the same answer as
 * the gate, as last stored. Draws nothing, so it needs no DebugBlock.
 */
export const keepsDebugRecords = () => __DEV__ || remembered === true;
