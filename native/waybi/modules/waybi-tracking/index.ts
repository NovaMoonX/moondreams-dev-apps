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
}

// Android only until iOS tracking lands (#1593).
const native = requireOptionalNativeModule<NativeTracking>('WaybiTracking');

/** False where the native side isn't built in yet (iOS until #1593). */
export const isTrackingAvailable = native != null;

function need(): NativeTracking {
  if (!native)
    throw new Error('Waybi tracking is not available on this platform yet');
  return native;
}

/** Starts tracking. Location permission, background location included, must already be granted. */
export const startTracking = () => need().start();
export const stopTracking = () => need().stop();
export const getTrackingStatus = () => need().getStatus();
export const getRecentPoints = (limit = 50) => need().getRecentPoints(limit);
/** Asks for fresher spots until `untilMs`, as a viewer would; a time in the past ends it. */
export const setTrackingDemand = (untilMs: number) => need().setDemand(untilMs);
/** Deletes the phone's kept points and counters, to start a test run clean. */
export const clearTrackingData = () => need().clearData();
