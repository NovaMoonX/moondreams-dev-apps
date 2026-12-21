// Waybi's tracking, as the app sees it (#1592). The native side runs on its own; this file only
// starts it, stops it and reads where it stands, so tracking never wakes JavaScript in the background.
import { requireOptionalNativeModule } from 'expo';

export type TrackingMode = 'STOPPED' | 'STATIONARY' | 'CONFIRMING' | 'MOVING';
export type TrackingProfile =
  'OFF' | 'PASSIVE' | 'LOW_POWER' | 'BALANCED' | 'HIGH_ACCURACY';
export type Freshness = 'NO_FIX' | 'FRESH' | 'STALE';

export interface TrackedPoint {
  atMs: number;
  lat: number;
  lon: number;
  accuracyM: number;
  speedMps?: number | null;
  source: 'GPS' | 'NETWORK' | 'FUSED' | 'PASSIVE';
  reason?: 'START' | 'HEARTBEAT' | 'MOVING' | 'STOP' | 'DEMAND';
  uploaded?: boolean;
}

export interface TrackingStatus {
  mode: TrackingMode;
  profile: TrackingProfile;
  intervalMs: number;
  freshness: Freshness;
  demandUntilMs: number | null;
  wakeAtMs: number | null;
  lastPoint: TrackedPoint | null;
  /** Points kept on the phone, and how many of them still wait for an upload. */
  keptPoints: number;
  waitingPoints: number;
  /** Counts kept natively for the test screen and battery runs, such as `samples.passive` or `kept.stop`. */
  counters: Record<string, number>;
}

interface NativeTracking {
  start(): Promise<void>;
  stop(): Promise<void>;
  getStatus(): TrackingStatus;
  getRecentPoints(limit: number): TrackedPoint[];
  setDemand(untilMs: number): Promise<void>;
  clearData(): Promise<void>;
  configureUploads(
    emulatorHost: string | null,
    emulatorPort: number | null,
    debugAppCheck: boolean,
  ): void;
  /** iOS only: asks for When In Use, then Always, as iOS requires. */
  requestPermission?(): Promise<'granted' | 'foreground-only' | 'denied'>;
  /** iOS only: what is granted now, read without asking. */
  getPermissions?(): Promise<IosPermissions>;
  getNotificationPermission?(): Promise<IosAnswer>;
  requestNotificationPermission?(): Promise<IosAnswer>;
}

type IosAnswer = 'notDetermined' | 'denied' | 'authorized';

/** What iOS has granted Waybi: location, whether it is precise, and motion ("unavailable" where the phone has none). */
export interface IosPermissions {
  location: 'notDetermined' | 'denied' | 'whenInUse' | 'always';
  precise: boolean;
  motion: IosAnswer | 'unavailable';
}

const native = requireOptionalNativeModule<NativeTracking>('WaybiTracking');

/** False where the native side isn't built in (a build without the module, or the web). */
export const isTrackingAvailable = native != null;

function need(): NativeTracking {
  if (!native)
    throw new Error('Waybi tracking is not available on this platform yet');
  return native;
}

/**
 * iOS: asks for location When In Use, then Always. Android asks with PermissionsAndroid instead (the app's job),
 * so this answers 'denied' there; use it on iOS only.
 */
export const requestIosLocationPermission = async () =>
  native?.requestPermission ? native.requestPermission() : 'denied';

/** iOS only: what is granted now, read without asking; null elsewhere. */
export const readIosPermissions = async () =>
  native?.getPermissions ? native.getPermissions() : null;
/** iOS only: whether notifications are allowed, and the ask for them. Null elsewhere. */
export const readIosNotificationPermission = async () =>
  native?.getNotificationPermission ? native.getNotificationPermission() : null;
export const requestIosNotificationPermission = async () =>
  native?.requestNotificationPermission ? native.requestNotificationPermission() : null;

/** Starts tracking. Location permission, background location included, must already be granted. */
export const startTracking = () => need().start();
export const stopTracking = () => need().stop();
export const getTrackingStatus = () => need().getStatus();
export const getRecentPoints = (limit = 50) => need().getRecentPoints(limit);
/** Asks for fresher spots until `untilMs`, as a viewer would; a time in the past ends it. */
export const setTrackingDemand = (untilMs: number) => need().setDemand(untilMs);
/**
 * Tells the native side how the app set up Firebase (the local emulator in development, and which App Check
 * provider), so uploads that run while JavaScript isn't running go to the same place with the same check.
 * Called once at start-up; does nothing where tracking isn't available.
 */
export function configureTrackingUploads(options: {
  emulatorHost?: string;
  emulatorPort?: number;
  debugAppCheck: boolean;
}) {
  native?.configureUploads(
    options.emulatorHost ?? null,
    options.emulatorPort ?? null,
    options.debugAppCheck,
  );
}

/** Deletes the phone's kept points and counters, to start a test run clean. */
export const clearTrackingData = () => need().clearData();
