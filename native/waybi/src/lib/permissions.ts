import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAuth } from '@react-native-firebase/auth';
import { getDatabase, ref, update } from '@react-native-firebase/database';
import type { Href } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Linking, PermissionsAndroid, Platform } from 'react-native';

import {
  getTrackingStatus,
  isTrackingAvailable,
  readIosNotificationPermission,
  readIosPermissions,
  requestIosLocationPermission,
  requestIosNotificationPermission,
  startTracking,
  stopTracking,
} from '../../modules/waybi-tracking';

// What Waybi may use on this phone, read again every time the app comes to the front, since a setting turned down
// in Settings (or reset by Android for an unused app) changes nothing until then. Location all the time and precise
// location are required: without either, nothing is shared. Notifications and motion are encouraged: tracking runs
// without them (mobile-design.md "Phone states").

export type LocationAccess = 'not-asked' | 'off' | 'while-using' | 'always';
export type Encouraged = 'not-asked' | 'off' | 'on';
export type PermissionState = {
  location: LocationAccess;
  precise: boolean;
  notifications: Encouraged;
  motion: Encouraged;
};
/** The first required permission still missing: any location, precise location, or location all the time. */
export type Missing = 'location' | 'precise' | 'always';

export function requiredMissing(state: PermissionState): Missing | null {
  if (state.location === 'not-asked' || state.location === 'off') return 'location';
  if (!state.precise) return 'precise';
  if (state.location === 'while-using') return 'always';
  return null;
}

/**
 * Why a spot stopped moving, kept on the spot itself (`waybi/live/{uid}/stopped`) until the next spot replaces it,
 * so the people watching read the reason instead of only seeing it get old.
 */
export type StoppedReason = 'location-off' | 'precise-off';
export const STOPPED_REASON_LINES: Record<StoppedReason, string> = {
  'location-off': 'Location is off on their phone',
  'precise-off': 'Precise location is off on their phone',
};

const ASKED_KEY = 'waybi:permissions-asked';
// Set once both required permissions were granted on this phone, so a later loss can be told from a first visit.
const HAD_KEY = 'waybi:had-location';
// Set when Waybi stopped tracking because a required permission was lost, so it starts again once it's back.
const STOPPED_KEY = 'waybi:tracking-stopped-for-permission';

type Asked = Partial<Record<'location' | 'notifications' | 'motion', true>>;

const readAsked = async (): Promise<Asked> => JSON.parse((await AsyncStorage.getItem(ASKED_KEY)) ?? '{}');
async function markAsked(name: keyof Asked) {
  await AsyncStorage.setItem(ASKED_KEY, JSON.stringify({ ...(await readAsked()), [name]: true }));
}

/** "Not now" on an ask: it isn't shown again, and what it asks for counts as turned off. */
export async function skipAsk(name: 'location' | 'notifications') {
  await markAsked(name);
  await refreshPermissions();
}

const P = PermissionsAndroid.PERMISSIONS;
const androidVersion = () => Number(Platform.Version);

async function readAndroid(asked: Asked): Promise<PermissionState> {
  const has = (permission: (typeof P)[keyof typeof P]) => PermissionsAndroid.check(permission);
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
    location: !anyLocation ? (asked.location ? 'off' : 'not-asked') : background ? 'always' : 'while-using',
    precise: fine,
    notifications: encouraged(notify, 'notifications'),
    motion: encouraged(motion, 'motion'),
  };
}

// "Not now" leaves iOS's own answer undecided, so the phone's note that it was asked turns that into "off".
async function readIos(asked: Asked): Promise<PermissionState> {
  const [read, notify] = await Promise.all([readIosPermissions(), readIosNotificationPermission()]);
  const answer = (value: string | null | undefined, name: keyof Asked): Encouraged =>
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
    precise: read?.precise ?? false,
    notifications: answer(notify, 'notifications'),
    motion: answer(read?.motion, 'motion'),
  };
}

/** Reads what is granted now, without asking for anything. */
export async function readPermissions(): Promise<PermissionState> {
  const asked = await readAsked();
  return Platform.OS === 'ios' ? readIos(asked) : readAndroid(asked);
}

// One shared read for every screen that shows it, refreshed whenever the app comes to the front. A read that
// finishes after a newer one started is dropped, so an answer given meanwhile is never undone by an older read.
let current: PermissionState | null = null;
const listeners = new Set<() => void>();
let latest = 0;

/** Reads again and tells every screen. */
export async function refreshPermissions(): Promise<PermissionState> {
  const mine = ++latest;
  const state = await readPermissions();
  if (mine === latest) {
    current = state;
    listeners.forEach((listener) => listener());
  }
  return state;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) void refreshPermissions().catch(() => undefined);
  const subscription = AppState.addEventListener('change', (next) => {
    if (next === 'active') void refreshPermissions().catch(() => undefined);
  });
  return () => {
    listeners.delete(listener);
    subscription.remove();
  };
}

/** What is granted now (null until the first read), re-read every time the app comes to the front. */
export function usePermissions(): PermissionState | null {
  return useSyncExternalStore(subscribe, () => current);
}

/** Starts tracking unless it is already running. */
async function ensureTracking() {
  if (!isTrackingAvailable || getTrackingStatus().mode !== 'STOPPED') return;
  await startTracking();
}

let readying: Promise<void> | null = null;
/** Called once every required permission is granted: remembers it and starts tracking, once at a time. */
export function onLocationReady(): Promise<void> {
  readying ??= (async () => {
    await AsyncStorage.removeItem(STOPPED_KEY);
    await AsyncStorage.setItem(HAD_KEY, 'true');
    await ensureTracking();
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
  const answers = await PermissionsAndroid.requestMultiple([P.ACCESS_FINE_LOCATION, P.ACCESS_COARSE_LOCATION]);
  const located = Object.values(answers).includes('granted');
  if (located && androidVersion() >= 29 && !(await readAsked()).motion) {
    await markAsked('motion');
    await PermissionsAndroid.request(P.ACTIVITY_RECOGNITION);
  }
  // Android 10 still asks for "Allow all the time" in a dialog; later versions only on their settings page.
  if (located && androidVersion() === 29) await PermissionsAndroid.request(P.ACCESS_BACKGROUND_LOCATION);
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
  else if (androidVersion() >= 33) await PermissionsAndroid.request(P.POST_NOTIFICATIONS);
  return refreshPermissions();
}

/** An encouraged permission's "Turn on": the dialog where Android can still show it, else Waybi's settings. */
export async function turnOnEncouraged(name: 'notifications' | 'motion') {
  if (Platform.OS === 'android') {
    const permission = name === 'notifications' ? P.POST_NOTIFICATIONS : P.ACTIVITY_RECOGNITION;
    if ((await PermissionsAndroid.request(permission)) !== 'never_ask_again') return refreshPermissions();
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
    lastTold = { reason, at: Date.now(), error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Keeps tracking in step with what is granted while someone is signed in: when a required permission that this
 * phone once had is gone, tracking stops and the people watching are told why; when it comes back, tracking starts
 * again. Answers whether the location screen should come back. Mount once, while someone is signed in.
 */
export function usePermissionWatch(onError: (error: unknown) => void): boolean {
  const state = usePermissions();
  const lost = useSyncExternalStore(subscribeLost, () => lostNow);
  useEffect(() => {
    if (state) keepInStep(requiredMissing(state)).catch(onError);
  }, [state, onError]);
  return lost;
}

let lostNow = false;
const lostListeners = new Set<() => void>();
function subscribeLost(listener: () => void) {
  lostListeners.add(listener);
  return () => lostListeners.delete(listener);
}

async function keepInStep(missing: Missing | null) {
  const [had, stopped] = await Promise.all([AsyncStorage.getItem(HAD_KEY), AsyncStorage.getItem(STOPPED_KEY)]);
  const wasLost = lostNow;
  lostNow = missing !== null && had === 'true';
  if (wasLost !== lostNow) lostListeners.forEach((listener) => listener());
  if (missing === null) {
    // Tracking starts from the location ask; here it only comes back after Waybi stopped it.
    if (stopped) await onLocationReady();
    else if (had !== 'true') await AsyncStorage.setItem(HAD_KEY, 'true');
    return;
  }
  if (!lostNow) return;
  if (!stopped && isTrackingAvailable && getTrackingStatus().mode !== 'STOPPED') {
    await stopTracking();
    await AsyncStorage.setItem(STOPPED_KEY, 'true');
  }
  const reason: StoppedReason = missing === 'precise' ? 'precise-off' : 'location-off';
  if (lastTold?.reason !== reason) await tellViewers(reason);
}

/**
 * Where a signed-in person goes before the rest of the app, or null once nothing is left to ask: the location ask
 * the first time, the missing-permission screen while a required permission is off, and the notifications ask once.
 * Each screen goes on to `next` when it is done.
 */
export function usePermissionsFirst(next: string): { checking: boolean; route: Href | null } {
  const state = usePermissions();
  if (!state) return { checking: true, route: null };
  const params = { next };
  if (state.location === 'not-asked') return { checking: false, route: { pathname: '/location-ask', params } };
  if (requiredMissing(state)) return { checking: false, route: { pathname: '/location-needed', params } };
  if (state.notifications === 'not-asked') return { checking: false, route: { pathname: '/notify-ask', params } };
  return { checking: false, route: null };
}
