import { useSyncExternalStore } from 'react';

import { useNetworkStatus } from '@hooks/useNetworkStatus';
import { getUpdateState, subscribeToUpdateState } from '@lib/app/appUpdate';

/** Whether a newer version is out and can be loaded now, which one, and whether it is loading and what stopped the last try. Every offer to update reads this, so they appear and go together. */
export function useAppUpdate() {
  const { isAvailable, isUpdating, liveVersion, problem } = useSyncExternalStore(
    subscribeToUpdateState,
    getUpdateState,
  );
  const networkStatus = useNetworkStatus();
  const isConnected =
    networkStatus !== 'offline' && networkStatus !== 'reconnecting';
  return { canUpdate: isAvailable && isConnected, isUpdating, liveVersion, problem };
}
