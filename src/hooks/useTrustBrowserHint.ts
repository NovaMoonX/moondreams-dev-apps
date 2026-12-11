import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/hooks/useAuth';
import { canKeepDeviceSecrets } from '@/lib/security';
import type { TrustedKeyStore } from '@/lib/security/trustedKey';

const HINT_AFTER_MS = 1000;
const HINT_MIN_MS = 2500;

/**
 * Whether a loading screen should show the "Trust this browser" hint: only on a browser that could keep the key and hasn't, once loading has run past a second.
 * `isHolding` asks the screen to stay up until the hint has been readable for 2.5 seconds; that is the most it ever adds.
 */
export function useTrustBrowserHint(
  store: Pick<TrustedKeyStore, 'trustedQueryOptions'>,
  isLoading: boolean,
) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const canKeep = canKeepDeviceSecrets();
  const isUntrusted =
    useQuery({
      ...store.trustedQueryOptions(uid ?? ''),
      enabled: canKeep && uid !== null,
      select: (isTrusted) => !isTrusted,
    }).data === true;
  const isEligible = canKeep && uid !== null && isUntrusted;

  const [shownAt, setShownAt] = useState<number | null>(null);
  const [isHoldOver, setIsHoldOver] = useState(false);

  useEffect(() => {
    if (!isEligible || !isLoading || shownAt !== null) return;
    const timer = setTimeout(() => setShownAt(Date.now()), HINT_AFTER_MS);
    return () => clearTimeout(timer);
  }, [isEligible, isLoading, shownAt]);

  useEffect(() => {
    if (shownAt === null) return;
    const timer = setTimeout(
      () => setIsHoldOver(true),
      Math.max(0, shownAt + HINT_MIN_MS - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [shownAt]);

  // Once the hold is over and loading has ended, the next loading starts its own second.
  useEffect(() => {
    if (!isHoldOver || isLoading) return;
    const timer = setTimeout(() => {
      setShownAt(null);
      setIsHoldOver(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [isHoldOver, isLoading]);

  const isHolding = shownAt !== null && !isHoldOver;
  return {
    isHolding,
    isHintShown: isEligible && shownAt !== null && (isLoading || isHolding),
  };
}
