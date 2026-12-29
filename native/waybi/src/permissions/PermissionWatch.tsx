import { router, usePathname, useRootNavigationState } from 'expo-router';
import { useCallback, useEffect } from 'react';

import { useAuth } from '@/auth/AuthProvider';
import { useShowError } from '@/debug/DebugDetails';
import { usePermissionWatch } from '@/lib/permissions';
import { holdCards } from '@/news/holdCards';
import { useHasAgreed } from '@/rules/rulesOk';

// The permission screens, and **Your account**, which the blocking screen opens so signing out never waits on it.
const ASK_SCREENS = ['/location-ask', '/location-needed', '/notify-ask'];
const OWN_SCREENS = [...ASK_SCREENS, '/account'];

/**
 * While someone is signed in: keeps tracking in step with what is granted, and brings back the location screen when
 * a setting was turned down.
 */
export function PermissionWatch() {
  const { user } = useAuth();
  // Not before Waybi's rules are agreed to: with location allowed already, this is what starts sharing it.
  const hasAgreed = useHasAgreed(user?.uid ?? null);
  return user && hasAgreed ? <Watch /> : null;
}

function Watch() {
  const showError = useShowError();
  const onError = useCallback(
    (error: unknown) =>
      showError("Couldn't update your sharing just now. Waybi tries again the next time you open it.", error),
    [showError],
  );
  const onReadError = useCallback(
    (error: unknown) =>
      showError("Couldn't check what Waybi may use on this phone. It checks again the next time you open it.", error),
    [showError],
  );
  const lost = usePermissionWatch(onError, onReadError);
  const pathname = usePathname();
  // No screens yet (the splash, or the update screen in their place): nothing to bring back over.
  const ready = Boolean(useRootNavigationState()?.key);
  useEffect(() => {
    if (ready && lost && !OWN_SCREENS.includes(pathname)) router.push('/location-needed');
  }, [ready, lost, pathname]);
  // A missing permission goes first: the map's cards wait for the next time they open Waybi.
  useEffect(() => {
    if (ASK_SCREENS.includes(pathname)) holdCards();
  }, [pathname]);
  return null;
}
