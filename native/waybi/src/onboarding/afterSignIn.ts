import { type Href, router, usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';

import { usePendingDeletion } from '@/account/PendingDeletion';
import { useAuth } from '@/auth/AuthProvider';
import { useMyCircleIds } from '@/data/circles';
import { usePermissionsFirst } from '@/lib/permissions';
import { showOnce } from '@/permissions/shownThisRun';
import { useWatchMode } from '@/permissions/watchOnly';

// The steps after sign-in. Someone with no circle is taken to **Start a circle or join one** when they land on Home (the map);
// an invite link opened before sign-in waits here and opens **Join with an invite** once they are in. "Maybe later"
// holds for the rest of the app's run, so Home stays reachable without a circle; signing out clears both.

/** Where a signed-in person lands: `/` before the tabs open, `/map` once they have. */
export const HOME_PATHS = ['/', '/map'];

let pendingInviteCode: string | null = null;
let laterThisRun = false;

/** Keeps a code from an invite link until the person is signed in. */
export function rememberInviteCode(code: string) {
  pendingInviteCode = code;
}

/** The join screen has the code: nothing waits any more. */
export function forgetInviteCode() {
  pendingInviteCode = null;
}

/** "Maybe later" on start-or-join. */
export function skipCirclesForNow() {
  laterThisRun = true;
}

function nextStep(hasCircle: boolean): Href | null {
  if (pendingInviteCode) {
    const code = pendingInviteCode;
    pendingInviteCode = null;
    return { pathname: '/onboarding/join', params: { code } };
  }
  return hasCircle || laterThisRun ? null : '/onboarding/start-or-join';
}

/** Run in the root routes: once the app is showing, sends Home on to the next onboarding step, if one is waiting. */
export function useAfterSignIn(showing: boolean) {
  const { user } = useAuth();
  const { cids } = useMyCircleIds(user?.uid ?? null);
  const pathname = usePathname();
  // The permission screens still waiting, in order: the location ask, the missing-location screen, the notifications ask.
  const watchMode = useWatchMode(user?.uid ?? null);
  const permissions = usePermissionsFirst('/map', watchMode);
  // Someone whose account is set to be deleted goes to Your account first (tabs layout); the permission asks and the
  // circle step wait for that read and never open over it (CI on #1770).
  const deletion = usePendingDeletion(user?.uid ?? null);
  const sentFor = useRef<string | null>(null);
  const signedInAs = useRef<string | null>(null);

  // Signing out ends the run's choices: the next person on this phone gets the circle step, and no one's code waits.
  useEffect(() => {
    const uid = user?.uid ?? null;
    if (signedInAs.current !== null && uid === null) {
      laterThisRun = false;
      pendingInviteCode = null;
      sentFor.current = null;
    }
    signedInAs.current = uid;
  }, [user]);

  useEffect(() => {
    if (!deletion.loaded || deletion.pending) return;
    if (
      !showing ||
      permissions.checking ||
      !user ||
      cids === null ||
      !HOME_PATHS.includes(pathname)
    )
      return;
    // Permissions first, on every path into the app (sign-in, an invite link, a later open): each ask opens once per
    // run from Home, and the circle step waits until each one still waiting has opened. Each ask goes back to Home
    // when answered or put off, which runs this again for the next. Opening here, in an effect, and not from the
    // tabs' render, is what keeps the two from racing (owner, Dec 23: a partner reached a circle never asked).
    if (permissions.route) {
      if (showOnce(permissions.route)) {
        router.push(permissions.route);
        return;
      }
    }
    // Once per sign-in: coming back to Home later never pushes the step again.
    if (sentFor.current === user.uid && !pendingInviteCode) return;
    sentFor.current = user.uid;
    const step = nextStep(cids.length > 0);
    if (step) router.push(step);
  }, [showing, permissions, user, cids, pathname, deletion.loaded, deletion.pending]);
}
