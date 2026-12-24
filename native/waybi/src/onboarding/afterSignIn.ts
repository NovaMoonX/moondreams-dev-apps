import { type Href, router, usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';

import { usePendingDeletion } from '@/account/PendingDeletion';
import { useAuth } from '@/auth/AuthProvider';
import { useMyCircleIds } from '@/data/circles';
import { usePermissionsFirst } from '@/lib/permissions';
import { permissionsShown } from '@/permissions/shownThisRun';

// The steps after sign-in. Someone with no circle is taken to **Start a circle or join one** when they land on Home (the map);
// an invite link opened before sign-in waits here and opens **Join with an invite** once they are in. "Maybe later"
// holds for the rest of the app's run, so Home stays reachable without a circle; signing out clears both.

/** Where a signed-in person lands: `/` before the tabs open, `/map` once they have. */
export const HOME_PATHS = ['/', '/map'];

let pendingInviteCode: string | null = null;
let laterThisRun = false;
// Whether the person has been off Home since the app started, which a permission screen they put off proves.
let leftHomeThisRun = false;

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

/**
 * Permissions first: the location and notification asks go here, ahead of the circle step, and return the screen to
 * open while one is still unanswered (their lane fills this in). Null means none is waiting.
 */
function permissionsStep(): Href | null {
  return null;
}

function nextStep(hasCircle: boolean): Href | null {
  const permissions = permissionsStep();
  if (permissions) return permissions;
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
  // The tabs show the permission screens first; the circle step waits until none is left, so the two never race.
  const permissions = usePermissionsFirst('/map');
  // Someone whose account is set to be deleted goes to Your account first (tabs layout); the circle step waits for
  // that read and never opens over it (CI on #1770).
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
    if (!HOME_PATHS.includes(pathname)) leftHomeThisRun = true;
  }, [pathname]);

  useEffect(() => {
    // A permission screen already shown and put off with Not now doesn't hold the circle step back once the person is
    // back on Home from it; on the render that opens it they are still on Home, so that alone never counts.
    const permissionsDone =
      !permissions.checking &&
      (permissions.route === null || (permissionsShown(permissions.route) && leftHomeThisRun));
    // Home is the map tab since the tabs open first (#1729), so `/map` counts as Home as well as `/`.
    if (!deletion.loaded || deletion.pending) return;
    if (!showing || !permissionsDone || !user || cids === null || !HOME_PATHS.includes(pathname)) return;
    // Once per sign-in: coming back to Home later never pushes the step again.
    if (sentFor.current === user.uid && !pendingInviteCode) return;
    sentFor.current = user.uid;
    const step = nextStep(cids.length > 0);
    if (step) router.push(step);
  }, [showing, permissions, user, cids, pathname, deletion.loaded, deletion.pending]);
}
