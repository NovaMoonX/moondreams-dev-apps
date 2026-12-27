import { useEffect } from 'react';
import { AppState } from 'react-native';

import { isTrackingAvailable, resumeTracking } from '../../modules/waybi-tracking';

/**
 * Each time Waybi opens or comes back to the front, tracking checks that it still runs and, after a long gap with no
 * spot, takes a fresh one at once (Dec 24: a phone that power saving had stopped showed a 17-hour-old spot, and took
 * three minutes after opening to send a new one). Nothing happens when tracking is off.
 */
export function useResumeOnOpen(signedIn: boolean): void {
  useEffect(() => {
    if (!signedIn || !isTrackingAvailable) return;
    const resume = () =>
      resumeTracking().catch((error) => console.warn('Could not check that tracking runs', error));
    void resume();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void resume();
    });
    return () => sub.remove();
  }, [signedIn]);
}
