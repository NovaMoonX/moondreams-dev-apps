import { getApp } from '@react-native-firebase/app';
import { getMessaging, setBackgroundMessageHandler } from '@react-native-firebase/messaging';

import { isTrackingAvailable, resumeTracking } from '../../modules/waybi-tracking';

/**
 * The server's silent push when this phone hasn't sent a spot in a while (functions/src/apps/waybi/quietPhones.ts):
 * Android wakes Waybi for it, even closed, and tracking checks it runs and takes a fresh spot. That spot is the answer;
 * only if none comes is the person notified. Registered before the app starts (index.js), as Firebase asks.
 * Nothing reaches a force-stopped app.
 */
export const QUIET_CHECK = 'waybi-quiet-check';

setBackgroundMessageHandler(getMessaging(getApp()), async (message) => {
  if (message.data?.kind !== QUIET_CHECK || !isTrackingAvailable) return;
  await resumeTracking()
    // The phone checks for this line (scripts/ciPowerSave.sh): it shows the push reached tracking with Waybi closed.
    .then(() => console.info('Waybi quiet check: tracking resumed'))
    .catch((error) => console.warn('Could not check tracking for the server', error));
});
