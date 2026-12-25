import AsyncStorage from '@react-native-async-storage/async-storage';

import { fixRequired, type Missing, type PermissionState, refreshPermissions, requiredMissing } from '@/lib/permissions';

import { getTrackingStatus, isTrackingAvailable, startTracking, stopTracking } from '../../modules/waybi-tracking';

// Saying yes to a Look from any level (owner, Dec 23, 9:58 PM ET): someone on Watch only, or who skipped location at
// sign-up, may have no location to send. The yes first gets what's missing, then starts sending for the Look, and
// tracking that started only for a Look stops again once no Look at them is running (src/live/useLiveDriver.ts).

const STARTED_FOR_LOOK = 'waybi.look.startedTracking';

/**
 * What a Look needs that the phone doesn't give yet, or null. Location "while using the app" is enough for a few
 * minutes started from the app, so "all the time" isn't asked for here.
 */
export function lookMissing(state: PermissionState | null): Missing | null {
  if (state === null) return null;
  const missing = requiredMissing(state);
  return missing === 'always' ? null : missing;
}

/** Asks for what's missing in the system's own dialog or settings; the answer is what's still missing after. */
export async function getWhatLookNeeds(missing: Missing): Promise<Missing | null> {
  await fixRequired(missing);
  return lookMissing(await refreshPermissions());
}

/** Starts tracking for a Look if it isn't running, and remembers that the Look started it. */
export async function startTrackingForLook() {
  if (!isTrackingAvailable || getTrackingStatus().mode !== 'STOPPED') return;
  await startTracking();
  await AsyncStorage.setItem(STARTED_FOR_LOOK, 'true');
}

/** Once no Look is running: stops tracking again if only a Look had started it. */
export async function stopTrackingAfterLooks() {
  if ((await AsyncStorage.getItem(STARTED_FOR_LOOK)) !== 'true') return;
  await AsyncStorage.removeItem(STARTED_FOR_LOOK);
  if (isTrackingAvailable && getTrackingStatus().mode !== 'STOPPED') await stopTracking(null);
}

/** The person starts tracking themselves: it no longer belongs to a Look, so the end of a Look leaves it running. */
export const forgetLookTracking = () => AsyncStorage.removeItem(STARTED_FOR_LOOK);

export const LOOK_NEEDS_LINE: Record<Missing, string> = {
  location: 'To let them look, Waybi needs your location. Tap below to turn it on.',
  'phone-location': "Your phone's location is off. Turn it on so they can see where you are.",
  precise: 'Turn on precise location so they see where you really are, not a rough area.',
  always: '',
};
