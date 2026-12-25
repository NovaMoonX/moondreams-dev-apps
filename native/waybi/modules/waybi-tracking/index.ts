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

/** One place for the phone to watch (#1605), as `src/places/watchList.ts` picks them. */
export interface WatchedPlaceInput {
  id: string;
  lat: number;
  lon: number;
  radiusM: number;
  /** The circles that hear about arriving and leaving; empty for the person's own day only. */
  reportTo: string[];
}

/** An arrival or departure the phone confirmed, kept on the phone with the account signed in at the time. */
export interface PlaceVisit {
  placeId: string;
  kind: 'ARRIVE' | 'LEAVE';
  atMs: number;
  reportTo: string[];
  uid: string;
  /** False until the server has it (`waybi/visits`). */
  sent: boolean;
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
  setWatchedPlaces?(placesJson: string): void;
  getVisits?(limit: number): string[];
  recordTestVisit?(placeId: string, kind: string): void;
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

/** Deletes the phone's kept points and counters, to start a test run clean. */
export const clearTrackingData = () => need().clearData();

/**
 * The places to watch for arriving and leaving (#1605): the whole list each time it changes. The phone registers
 * geofences for them (on an iPhone, the nearest 19) while tracking runs. Does nothing where tracking isn't available.
 */
export function setWatchedPlaces(places: WatchedPlaceInput[]) {
  native?.setWatchedPlaces?.(JSON.stringify(places));
}

/**
 * Development builds only: records a visit as if the phone had confirmed it, so the emulator check can prove that a
 * visit recorded offline reaches the server once the phone is back online. Release builds ignore it.
 */
export function recordTestVisit(placeId: string, kind: 'ARRIVE' | 'LEAVE') {
  native?.recordTestVisit?.(placeId, kind);
}

/** The newest visits the phone confirmed, newest first. */
export function getPlaceVisits(limit = 50): PlaceVisit[] {
  return (native?.getVisits?.(limit) ?? []).map(
    (text) => JSON.parse(text) as PlaceVisit,
  );
}
