import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAuth } from '@react-native-firebase/auth';
import { getDatabase, ref, update } from '@react-native-firebase/database';
import type { Href } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Linking, PermissionsAndroid, Platform } from 'react-native';

import {
  getTrackingStatus,
  isBackgroundRestricted,
  isPhoneLocationOn,
  isTrackingAvailable,
  readIosNotificationPermission,
  readIosPermissions,
  requestIosLocationPermission,
  requestIosNotificationPermission,
  startTracking,
  stopTracking,
  type StoppedReason,
} from '../../modules/waybi-tracking';

// What Waybi may use on this phone, read again every time the app comes to the front, since a setting turned down
// in Settings (or reset by Android for an unused app) changes nothing until then. Location all the time and precise
// location are required: without either, nothing is shared. Notifications and motion are encouraged: tracking runs
// without them (mobile-design.md "Phone states").

export type LocationAccess = 'not-asked' | 'off' | 'while-using' | 'always';
export type Encouraged = 'not-asked' | 'off' | 'on';
export type PermissionState = {
  location: LocationAccess;
  /** The phone-wide Location switch (Android); off, nothing gets a location whatever Waybi was granted. */
  phoneLocationOn: boolean;
  /** Whether the system's own location question can still be shown (iOS asks once; Android always tries). */
  canAskLocation: boolean;
  precise: boolean;
  notifications: Encouraged;
  motion: Encouraged;
  /** Android's battery setting for Waybi is Restricted, so tracking and Live can stop in the background. */
  backgroundRestricted: boolean;
};
/**
 * The first required permission still missing: any location, the phone's own Location switch, precise location, or
 * location all the time.
 */
export type Missing = 'location' | 'phone-location' | 'precise' | 'always';

export function requiredMissing(state: PermissionState): Missing | null {
  if (state.location === 'not-asked' || state.location === 'off')
    return 'location';
  if (!state.phoneLocationOn) return 'phone-location';
  if (!state.precise) return 'precise';
  if (state.location === 'while-using') return 'always';
  return null;
}

/**
 * Why a spot stopped moving, kept on the spot itself (`waybi/live/{uid}/stopped`) while tracking stays stopped (the
 * tracker sends it with every upload, `stopTracking(reason)`), so the people watching read the reason instead of only
 * seeing it get old.
 */
export type { StoppedReason };
export const STOPPED_REASON_LINES: Record<StoppedReason, string> = {
  'location-off': 'Location is off on their phone',
  'precise-off': 'Precise location is off on their phone',
  'background-off': 'Their phone shares only while Waybi is open',
};

const stoppedReasonFor = (missing: Missing): StoppedReason =>
  missing === 'precise'
    ? 'precise-off'
    : missing === 'always'
      ? 'background-off'
      : 'location-off';

const ASKED_KEY = 'waybi:permissions-asked';
// Per account, since a second account on this phone has its own sharing to keep in step. HAD: both required
// permissions were granted, so a later loss can be told from a first visit. STOPPED: Waybi stopped tracking because a
// required permission was lost, so it starts again once it's back, and only then.
const accountKeys = () => {
  const uid = getAuth().currentUser?.uid;
  return uid
    ? {
        had: `waybi:had-location:${uid}`,
        stopped: `waybi:tracking-stopped-for-permission:${uid}`,
      }
    : null;
};

type Asked = Partial<Record<'location' | 'notifications' | 'motion', true>>;

const readAsked = async (): Promise<Asked> =>
  JSON.parse((await AsyncStorage.getItem(ASKED_KEY)) ?? '{}');
async function markAsked(name: keyof Asked) {
  await AsyncStorage.setItem(
    ASKED_KEY,
    JSON.stringify({ ...(await readAsked()), [name]: true }),
  );
}

/** "Not now" on an ask: it isn't shown again, and what it asks for counts as turned off. */
export async function skipAsk(name: 'location' | 'notifications') {
  await markAsked(name);
  await refreshPermissions();
}

const P = PermissionsAndroid.PERMISSIONS;
const androidVersion = () => Number(Platform.Version);

async function readAndroid(asked: Asked): Promise<PermissionState> {
  const has = (permission: (typeof P)[keyof typeof P]) =>
    PermissionsAndroid.check(permission);
  const [fine, coarse, background, notify, motion] = await Promise.all([
    has(P.ACCESS_FINE_LOCATION),
    has(P.ACCESS_COARSE_LOCATION),
    androidVersion() >= 29 ? has(P.ACCESS_BACKGROUND_LOCATION) : true,
    androidVersion() >= 33 ? has(P.POST_NOTIFICATIONS) : true,
    androidVersion() >= 29 ? has(P.ACTIVITY_RECOGNITION) : true,
  ]);
  const encouraged = (granted: boolean, name: keyof Asked): Encouraged =>
    granted ? 'on' : asked[name] ? 'off' : 'not-asked';
  const anyLocation = fine || coarse;
  return {
    location: !anyLocation
      ? asked.location
        ? 'off'
        : 'not-asked'
      : background
        ? 'always'
        : 'while-using',
    phoneLocationOn: isPhoneLocationOn(),
    canAskLocation: true,
    precise: fine,
    notifications: encouraged(notify, 'notifications'),
    // Physical activity is asked with location, so location already granted some other way (Android's settings, an
    // update from before Waybi asked, a test phone) leaves it with no ask of its own: it counts as off, so its line
    // and Turn on show (a never-asked permission still gets Android's dialog from Turn on).
    motion: motion ? 'on' : anyLocation ? 'off' : encouraged(motion, 'motion'),
    backgroundRestricted: isBackgroundRestricted(),
  };
}

// "Not now" leaves iOS's own answer undecided, so the phone's note that it was asked turns that into "off".
async function readIos(asked: Asked): Promise<PermissionState> {
  const [read, notify] = await Promise.all([
    readIosPermissions(),
    readIosNotificationPermission(),
  ]);
  const answer = (
    value: string | null | undefined,
    name: keyof Asked,
  ): Encouraged =>
    value === 'authorized' || value === 'unavailable'
      ? 'on'
      : value === 'notDetermined' && !asked[name]
        ? 'not-asked'
        : 'off';
  const location: Record<string, LocationAccess> = {
    always: 'always',
    whenInUse: 'while-using',
    notDetermined: asked.location ? 'off' : 'not-asked',
  };
  return {
    location: location[read?.location ?? ''] ?? 'off',
    // iOS reports its own Location Services switch as a refusal, so it reads as location off.
    phoneLocationOn: true,
    canAskLocation: read?.location === 'notDetermined',
    precise: read?.precise ?? false,
    notifications: answer(notify, 'notifications'),
    motion: answer(read?.motion, 'motion'),
    // iOS has no Restricted setting like Android's; Background App Refresh doesn't stop location updates.
    backgroundRestricted: false,
  };
}

/** Reads what is granted now, without asking for anything. */
export async function readPermissions(): Promise<PermissionState> {
  const asked = await readAsked();
  return Platform.OS === 'ios' ? readIos(asked) : readAndroid(asked);
}

// One shared read for every screen that shows it, refreshed whenever the app comes to the front, by one AppState
// listener for all of them. A read that finishes after a newer one started is dropped, so an answer given meanwhile is
// never undone by an older read. A failed read keeps the last good state and keeps the error, which the permission
// watch shows, so nothing waits on a read that never comes.
export type PermissionRead = { state: PermissionState | null; error: unknown };
let current: PermissionRead = { state: null, error: null };
const listeners = new Set<() => void>();
let latest = 0;
let appState: { remove: () => void } | null = null;

function publish(next: PermissionRead) {
  current = next;
  listeners.forEach((listener) => listener());
}

/** Reads again and tells every screen. */
export async function refreshPermissions(): Promise<PermissionState> {
  const mine = ++latest;
  try {
    const state = await readPermissions();
    if (mine === latest) publish({ state, error: null });
    return state;
  } catch (error) {
    if (mine === latest) publish({ state: current.state, error });
    throw error;
  }
}

// Every caller of this one has a failure in the store already, so it adds no handler of its own.
const refreshInStore = () =>
  refreshPermissions().then(undefined, () => undefined);

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    void refreshInStore();
    appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') void refreshInStore();
    });
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      appState?.remove();
      appState = null;
    }
  };
}

/** What is granted now (null until the first read), and the last read's failure, re-read at every return to the front. */
export function usePermissionRead(): PermissionRead {
  return useSyncExternalStore(subscribe, () => current);
}

/** What is granted now (null until the first read), re-read every time the app comes to the front. */
export function usePermissions(): PermissionState | null {
  return usePermissionRead().state;
}

/** Starts tracking unless it is already running. */
async function ensureTracking() {
  if (!isTrackingAvailable || getTrackingStatus().mode !== 'STOPPED') return;
  await startTracking();
}

// The reason last handed to the tracker, so a reason that changes while it stays stopped reaches its uploads too.
let stoppedFor: StoppedReason | null = null;

let readying: Promise<void> | null = null;
/**
 * Called once every required permission is granted: remembers it and takes the reason off the spot. Tracking starts
 * only when the person is setting Waybi up (`setup`, the asks and the screens routing sends them to) or when Waybi
 * itself stopped it for a permission, never because a screen happened to see everything granted. Once at a time.
 */
export function onLocationReady({ setup }: { setup: boolean }): Promise<void> {
  readying ??= (async () => {
    const keys = accountKeys();
    if (!keys) return;
    const stopped = await AsyncStorage.getItem(keys.stopped);
    await AsyncStorage.removeItem(keys.stopped);
    await AsyncStorage.setItem(keys.had, 'true');
    if (setup || stopped) await ensureTracking();
    // Left stopped (the person stopped it): the tracker forgets the reason, so its uploads stop carrying it.
    else if (isTrackingAvailable && getTrackingStatus().mode === 'STOPPED')
      await stopTracking(null);
    stoppedFor = null;
    await tellViewers(null);
  })().finally(() => {
    readying = null;
  });
  return readying;
}

/**
 * Android's location dialog, with precise and approximate together as Android 12 and later require, then the activity
 * sensor the first time location is granted, since it is what lets Waybi check less often. Answers what was picked
 * for precise location.
 */
async function askAndroidLocation() {
  const answers = await PermissionsAndroid.requestMultiple([
    P.ACCESS_FINE_LOCATION,
    P.ACCESS_COARSE_LOCATION,
  ]);
  const located = Object.values(answers).includes('granted');
  if (located && androidVersion() >= 29 && !(await readAsked()).motion) {
    await markAsked('motion');
    await PermissionsAndroid.request(P.ACTIVITY_RECOGNITION);
  }
  // Android 10 still asks for "Allow all the time" in a dialog; later versions only on their settings page.
  if (located && androidVersion() === 29)
    await PermissionsAndroid.request(P.ACCESS_BACKGROUND_LOCATION);
  return answers[P.ACCESS_FINE_LOCATION];
}

/**
 * The location ask's Continue: the system's own questions in the order each platform requires. Location all the
 * time is a second step on Android 11 and later, which only its settings page can grant: the screen after this one
 * sends people there.
 */
export async function askForLocation(): Promise<PermissionState> {
  await markAsked('location');
  if (Platform.OS === 'ios') await requestIosLocationPermission();
  else await askAndroidLocation();
  return refreshPermissions();
}

/**
 * The missing screen's main button: asks again in the system's own dialog where the platform still can (Android
 * opens the location page of its settings for "Allow all the time"), and otherwise opens Waybi's settings.
 */
export async function fixRequired(missing: Missing): Promise<PermissionState> {
  if (missing === 'phone-location') {
    // The phone's own Location switch: its location page, or Waybi's settings where that page can't be opened.
    await Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS').catch(
      () => Linking.openSettings(),
    );
    return refreshPermissions();
  }
  if (Platform.OS === 'ios') {
    // iOS asks once; after "Not now" its question is still unanswered and can be shown.
    const read = await readIosPermissions();
    if (read?.location === 'notDetermined') return askForLocation();
    await Linking.openSettings();
    return refreshPermissions();
  }
  await markAsked('location');
  const answer =
    missing === 'always' && androidVersion() >= 30
      ? await PermissionsAndroid.request(P.ACCESS_BACKGROUND_LOCATION)
      : await askAndroidLocation();
  // Android shows no dialog once someone has said no twice: its settings are the only way left.
  if (answer === 'never_ask_again') await Linking.openSettings();
  return refreshPermissions();
}

/** The notifications ask's Continue. Android before 13 needs no ask. */
export async function askForNotifications(): Promise<PermissionState> {
  await markAsked('notifications');
  if (Platform.OS === 'ios') await requestIosNotificationPermission();
  else if (androidVersion() >= 33)
    await PermissionsAndroid.request(P.POST_NOTIFICATIONS);
  return refreshPermissions();
}

/** An encouraged permission's "Turn on": the dialog where Android can still show it, else Waybi's settings. */
export async function turnOnEncouraged(name: 'notifications' | 'motion') {
  if (Platform.OS === 'android') {
    const permission =
      name === 'notifications' ? P.POST_NOTIFICATIONS : P.ACTIVITY_RECOGNITION;
    if ((await PermissionsAndroid.request(permission)) !== 'never_ask_again')
      return refreshPermissions();
  }
  await Linking.openSettings();
  return refreshPermissions();
}

type Told = { reason: StoppedReason | null; at: number; error: string | null };
let lastTold: Told | null = null;
/** What the last attempt to tell the people watching did, for the debug view. */
export const getLastTold = () => lastTold;

/** Puts the reason on the live spot, or takes it off. A spot not uploaded yet has nothing to mark. */
async function tellViewers(reason: StoppedReason | null) {
  const uid = getAuth().currentUser?.uid;
  if (!uid) return;
  try {
    await update(ref(getDatabase(), `waybi/live/${uid}`), { stopped: reason });
    lastTold = { reason, at: Date.now(), error: null };
  } catch (error) {
    lastTold = {
      reason,
      at: Date.now(),
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Keeps tracking in step with what is granted while someone is signed in: when a required permission that this
 * phone once had is gone, tracking stops and the people watching are told why; when it comes back, tracking starts
 * again. Answers whether the location screen should come back. Mount once, while someone is signed in.
 */
export function usePermissionWatch(
  onError: (error: unknown) => void,
  onReadError: (error: unknown) => void,
): boolean {
  const { state, error } = usePermissionRead();
  const lost = useSyncExternalStore(subscribeLost, () => lostNow);
  useEffect(() => {
    if (state) keepInStep(requiredMissing(state)).catch(onError);
  }, [state, onError]);
  useEffect(() => {
    if (error) onReadError(error);
  }, [error, onReadError]);
  return lost;
}

let lostNow = false;
const lostListeners = new Set<() => void>();
function subscribeLost(listener: () => void) {
  lostListeners.add(listener);
  return () => lostListeners.delete(listener);
}

async function keepInStep(missing: Missing | null) {
  const keys = accountKeys();
  if (!keys) return;
  const [had, stopped] = await Promise.all([
    AsyncStorage.getItem(keys.had),
    AsyncStorage.getItem(keys.stopped),
  ]);
  const wasLost = lostNow;
  lostNow = missing !== null && had === 'true';
  if (wasLost !== lostNow) lostListeners.forEach((listener) => listener());
  if (missing === null) {
    // After the first time, tracking only comes back here when Waybi stopped it; a stop the person made stays.
    if (stopped) await onLocationReady({ setup: false });
    // The first time this account sees everything granted (granted before, or in Settings), Waybi is being set up,
    // so tracking starts as it does from the ask.
    else if (had !== 'true') await onLocationReady({ setup: true });
    // A reason that couldn't be taken off the spot is tried again.
    else if (lastTold?.reason === null && lastTold.error)
      await tellViewers(null);
    return;
  }
  if (!lostNow) return;
  const reason = stoppedReasonFor(missing);
  if (isTrackingAvailable) {
    const running = getTrackingStatus().mode !== 'STOPPED';
    if (running || stoppedFor !== reason) {
      await stopTracking(reason);
      stoppedFor = reason;
      // Only a stop Waybi made for a permission is undone by itself; a stop the person made stays.
      if (running) await AsyncStorage.setItem(keys.stopped, 'true');
    }
  }
  // Told again when the reason changed, or when the last try failed.
  if (lastTold?.reason !== reason || lastTold.error) await tellViewers(reason);
}

/**
 * Where a signed-in person goes before the rest of the app, or null once nothing is left: the location ask, the
 * missing-location screen while location is short of what Waybi needs, then the notifications ask once. Each screen
 * goes on to `next` when it is done. Only someone who chose to only watch, or a watcher who later started sharing
 * (`watchMode`, src/permissions/watchOnly.ts), goes past the missing-location screen; for them the map and Sharing
 * say what is missing instead (owner, Dec 23).
 */
export function usePermissionsFirst(
  next: string,
  watchMode: 'watching' | 'started' | null | undefined,
): { checking: boolean; route: Href | null } {
  const { state, error } = usePermissionRead();
  // A read that failed lets people in rather than hold them on a spinner; the watch shows the failure.
  if (!state) return { checking: !error, route: null };
  if (watchMode === undefined) return { checking: true, route: null };
  const params = { next };
  if (state.location === 'not-asked' && watchMode === null)
    return { checking: false, route: { pathname: '/location-ask', params } };
  if (requiredMissing(state) && watchMode === null)
    return { checking: false, route: { pathname: '/location-needed', params } };
  if (state.notifications === 'not-asked')
    return { checking: false, route: { pathname: '/notify-ask', params } };
  return { checking: false, route: null };
}
