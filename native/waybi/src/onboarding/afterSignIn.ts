import { type Href, router, usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { usePendingDeletion } from '@/account/PendingDeletion';
import { useAuth } from '@/auth/AuthProvider';
import { useMyCircleIds } from '@/data/circles';
import { usePermissionsFirst } from '@/lib/permissions';
import { forgetOpened, permissionsShown } from '@/permissions/shownThisRun';
import { useWatchMode } from '@/permissions/watchOnly';

import { planPermissions, RETRY_MS } from './afterSignInPlan';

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
  if (pendingInviteCode) return { pathname: '/onboarding/join', params: { code: pendingInviteCode } };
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
  // The circle step, once per sign-in: done once its screen has really opened, not when it was only pushed.
  const sentFor = useRef<string | null>(null);
  const signedInAs = useRef<string | null>(null);
  // The last push of a permission screen or the circle step, so a push lost while another screen was still leaving is
  // sent again after RETRY_MS (src/onboarding/afterSignInPlan.ts), and a push on its way isn't sent twice.
  const pushed = useRef<{ key: string; at: number } | null>(null);
  const [tick, setTick] = useState(0);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (retry.current) clearTimeout(retry.current);
  }, []);
  const lookAgainAt = (at: number) => {
    if (retry.current) clearTimeout(retry.current);
    retry.current = setTimeout(() => setTick((t) => t + 1), Math.max(0, at - Date.now()) + 50);
  };

  // The circle step's screen opening is what marks it done for this sign-in, and what lets an invite's code go.
  useEffect(() => {
    if (!user || !pathname.startsWith('/onboarding/')) return;
    sentFor.current = user.uid;
    if (pathname === '/onboarding/join') pendingInviteCode = null;
  }, [pathname, user]);

  // Signing out ends the run's choices: the next person on this phone gets the circle step, and no one's code waits.
  useEffect(() => {
    const uid = user?.uid ?? null;
    if (signedInAs.current !== null && uid === null) {
      laterThisRun = false;
      pendingInviteCode = null;
      sentFor.current = null;
      pushed.current = null;
      forgetOpened();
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
    // run from Home, and the circle step waits until each one still waiting has really opened (the screen marks
    // itself). A push that never showed its screen is sent again (Dec 28, #1996). Each ask goes back to Home when
    // answered or put off, which runs this again for the next. Opening here, in an effect, and not from the
    // tabs' render, is what keeps the two from racing (owner, Dec 23: a partner reached a circle never asked).
    const now = Date.now();
    const route = permissions.route;
    const key = route ? (typeof route === 'object' && 'pathname' in route ? String(route.pathname) : String(route)) : null;
    const plan = planPermissions({
      now,
      route: key,
      opened: key !== null && permissionsShown(key),
      sentAt: key !== null && pushed.current?.key === key ? pushed.current.at : null,
    });
    if (plan.kind === 'retry-at') return lookAgainAt(plan.at);
    if (plan.kind === 'open' && route) {
      // Sent again: navigate, which goes to the screen if it did open late rather than stacking a second copy. Only
      // ever from Home (the check above), so a retry never opens over a screen the person has moved to.
      const again = pushed.current?.key === plan.key;
      pushed.current = { key: plan.key, at: now };
      if (again) router.navigate(route);
      else router.push(route);
      return lookAgainAt(now + RETRY_MS);
    }
    // Once per sign-in: coming back to Home after the step has opened never pushes it again.
    if (sentFor.current === user.uid && !pendingInviteCode) return;
    const step = nextStep(cids.length > 0);
    if (!step) {
      sentFor.current = user.uid;
      return;
    }
    const stepKey = typeof step === 'object' && 'pathname' in step ? String(step.pathname) : String(step);
    if (pushed.current?.key === stepKey && now - pushed.current.at < RETRY_MS)
      return lookAgainAt(pushed.current.at + RETRY_MS);
    const stepAgain = pushed.current?.key === stepKey;
    pushed.current = { key: stepKey, at: now };
    if (stepAgain) router.navigate(step);
    else router.push(step);
    lookAgainAt(now + RETRY_MS);
  }, [showing, permissions, user, cids, pathname, deletion.loaded, deletion.pending, tick]);
}
