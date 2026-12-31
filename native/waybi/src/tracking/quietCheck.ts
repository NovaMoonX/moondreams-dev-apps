import { getApp } from '@react-native-firebase/app';
import { getMessaging, setBackgroundMessageHandler } from '@react-native-firebase/messaging';

import { isTrackingAvailable, resumeTrackingFromPush } from '../../modules/waybi-tracking';

/**
 * The server's silent push when this phone hasn't sent a spot in a while (functions/src/apps/waybi/quietPhones.ts):
 * Android wakes Waybi for it, even closed, and tracking checks it runs and takes a fresh spot. That spot is the answer;
 * only if none comes is the person notified. Registered before the app starts (index.js), as Firebase asks.
 * Nothing reaches a force-stopped app. The server sends it again while the phone stays quiet (Dec 29), at normal
 * priority, so one lands after power saving ends.
 */
export const QUIET_CHECK = 'waybi-quiet-check';

setBackgroundMessageHandler(getMessaging(getApp()), async (message) => {
  if (message.data?.kind !== QUIET_CHECK || !isTrackingAvailable) return;
  // Counted as `wakes.push` in the tracking log, apart from opening Waybi (`resumes.open`).
  await resumeTrackingFromPush()
    // The phone checks for this line (scripts/ciPowerSave.sh): it shows the push reached tracking with Waybi closed.
    .then(() => console.info('Waybi quiet check: tracking resumed'))
    .catch((error) => console.warn('Could not check tracking for the server', error));
});
