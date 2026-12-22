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

/** One read of the phone's battery (Android; iOS reports none yet). */
export interface BatteryReading {
  atMs: number;
  levelPct: number;
  /** The battery's charge counter in µAh, where the phone keeps one. */
  chargeUah: number | null;
  charging: boolean;
  plugged?: string | null;
  /** Why the row was logged: `interval`, `mode`, `profile`, `clear`, `trip-start`, `trip-end`. */
  reason?: string | null;
  mode?: TrackingMode | null;
  profile?: TrackingProfile | null;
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
  /** When the counters began: the last clear. Missing on iOS, and null on an install that counted before it was kept. */
  countersSinceMs?: number | null;
  /** The battery as read just now. Missing on iOS. */
  battery?: BatteryReading | null;
}

interface NativeTracking {
  start(): Promise<void>;
  stop(): Promise<void>;
  getStatus(): TrackingStatus;
  getRecentPoints(limit: number): TrackedPoint[];
  setDemand(untilMs: number): Promise<void>;
  /** Android only so far. */
  getPointsBetween?(fromMs: number, toMs: number, limit: number): TrackedPoint[];
  getBatteryLog?(sinceMs: number, limit: number): BatteryReading[];
  markBattery?(reason: string): Promise<BatteryReading | null>;
  clearData(): Promise<void>;
  configureUploads(
    emulatorHost: string | null,
    emulatorPort: number | null,
    debugAppCheck: boolean,
  ): void;
  /** iOS only: asks for When In Use, then Always, as iOS requires. */
  requestPermission?(): Promise<'granted' | 'foreground-only' | 'denied'>;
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

/**
 * Points kept between two times, oldest first. Where the phone can't ask by time (iOS for now), the newest 500 in
 * that window.
 */
export const getPointsBetween = (fromMs: number, toMs: number): TrackedPoint[] =>
  native?.getPointsBetween
    ? native.getPointsBetween(fromMs, toMs, 20_000)
    : need()
        .getRecentPoints(500)
        .filter((p) => p.atMs >= fromMs && p.atMs <= toMs)
        .reverse();

/** The battery log since `sinceMs`, newest first; empty where the phone doesn't keep one (iOS for now). */
export const getBatteryLog = (
  sinceMs: number,
  limit = 500,
): BatteryReading[] =>
  native?.getBatteryLog ? native.getBatteryLog(sinceMs, limit) : [];

/** Logs the battery now, for a trip's start or end, and answers the reading (null where there is none). */
export const markBattery = async (reason: string) =>
  native?.markBattery ? native.markBattery(reason) : null;

/** Deletes the phone's kept points and counters, to start a test run clean. The battery log stays. */
export const clearTrackingData = () => need().clearData();
