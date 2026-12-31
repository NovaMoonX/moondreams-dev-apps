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
  /** Battery Saver is on. Read with the live battery only; logged rows leave it out. */
  powerSaver?: boolean;
  /**
   * What the phone does to location while its power saving is on (Android's getLocationPowerSaveMode; 0 is nothing).
   * Missing until tracking reports it (#2088).
   */
  locationSaveMode?: number | null;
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
  /** For the tracking log (Dec 24): whether the tracking service runs now. Missing on iOS, which has none. */
  serviceRunning?: boolean;
  /** Power saving (Battery Saver, Low Power Mode) is on now. */
  powerSave?: boolean;
  /** Location as the phone allows it now: all the time, only while Waybi is open, or not at all. */
  locationAccess?: 'always' | 'while-using' | 'off';
}

/** One place for the phone to watch (#1605), as `src/places/watchList.ts` picks them. */
export interface WatchedPlaceInput {
  id: string;
  lat: number;
  lon: number;
  radiusM: number;
  /** The circles that hear about arriving and leaving; empty when none does, and then nothing is kept or sent. */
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
/**
 * Why the app stopped tracking, kept on the native side while tracking stays stopped and sent with every upload of the
 * latest spot (`waybi/live/{uid}/stopped`), so an upload never wipes it. Only these values: database.rules.json
 * refuses any other, and a refused upload holds back every point after it (`npm run stopped:check`).
 */
export type StoppedReason = 'location-off' | 'precise-off' | 'background-off';
/** Whether the phone sends Live: off, at the Live pace, or slowed to every few minutes (src/live/liveState.ts). */
export type LiveMode = 'OFF' | 'ON' | 'SLOWED';

interface NativeTracking {
  start(): Promise<void>;
  stop(reason: StoppedReason | null): Promise<void>;
  getStatus(): TrackingStatus;
  getRecentPoints(limit: number): TrackedPoint[];
  setDemand(untilMs: number): Promise<void>;
  resume(): Promise<void>;
  /** Android only: the same check as resume, counted as woken by the server's silent push (`wakes.push`). */
  resumeFromPush?(): Promise<void>;
  /** Android only: the quiet notification when power saving pauses sharing, its setting and when it may show. */
  getPowerSaveNotice?(): boolean;
  setPowerSaveNotice?(on: boolean): void;
  setSharingWindow?(fromMs: number, untilMs: number): void;
  /** What people see from now on, as JSON (`Stretch[]`). Android only; missing until tracking's part of #2101 is in. */
  setWhoSees?(stretches: string): void;
  setDevicePath?(path: string | null): void;
  setLive(
    mode: LiveMode,
    untilMs: number,
    pausedReason: 'battery' | 'saver' | null,
  ): Promise<void>;
  /**
   * Whether Live keeps normal speed through this slowdown (#2088). Kept by tracking, which follows it with Waybi closed
   * and ends it itself. A build whose tracking has neither never offers the choice.
   */
  getKeepNormalSpeed?(): boolean;
  setKeepNormalSpeed?(on: boolean): Promise<void>;
  /** Android only so far. */
  getPointsBetween?(fromMs: number, toMs: number, limit: number): TrackedPoint[];
  getSpotTimes?(fromMs: number, toMs: number, thinMs: number): number[];
  getBatteryLog?(sinceMs: number, limit: number): BatteryReading[];
  markBattery?(reason: string): Promise<BatteryReading | null>;
  clearData(): Promise<void>;
  configureUploads(
    emulatorHost: string | null,
    emulatorPort: number | null,
    debugAppCheck: boolean,
  ): void;
  setWatchedPlaces?(placesJson: string): void;
  getVisits?(limit: number): string[];
  recordTestVisit?(placeId: string, kind: string): void;
  holdUploads?(held: boolean, uid: string | null, picksJson: string | null): void;
  /** iOS only: asks for When In Use, then Always, as iOS requires. */
  requestPermission?(): Promise<'granted' | 'foreground-only' | 'denied'>;
  /** iOS only: what is granted now, read without asking. */
  getPermissions?(): Promise<IosPermissions>;
  getNotificationPermission?(): Promise<IosAnswer>;
  requestNotificationPermission?(): Promise<IosAnswer>;
  /** Android only: the phone-wide Location switch, which turns location off whatever the app's permission says. */
  isLocationEnabled?(): boolean;
  isBackgroundRestricted?(): boolean;
  /** The last accepted fix alone, without the counts getStatus reads from storage (your own dot reads it each second). */
  getLastPoint?(): TrackedPoint | null;
  /** Android only: what Android reports at the bottom of the screen, in dp (`getBottomBars`). */
  getBottomBars?(): BottomBars | null;
}

/** What Android reports at the bottom of the screen, in dp: the readings that tell a short reported bar apart. */
export interface BottomBars {
  navigationBars: number;
  navigationBarsIgnoringVisibility: number;
  tappableElement: number;
  mandatorySystemGestures: number;
  systemBars: number;
  /** 0 three buttons, 1 two buttons, 2 gestures, -1 not reported. */
  navigationMode: number;
  windowHeight: number;
  displayHeight: number;
  density: number;
  fontScale: number;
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

/** Android: the bottom bars as Android reports them; null on iOS, before there's a window, or in a build without them. */
export const readBottomBars = (): BottomBars | null => native?.getBottomBars?.() ?? null;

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

/** Android: whether the phone's own Location switch is on. True where it can't be read (iOS reports it as denied). */
export const isPhoneLocationOn = () =>
  native?.isLocationEnabled ? native.isLocationEnabled() : true;

/** Android: whether Waybi's battery setting is Restricted, which lets Android stop tracking in the background. */
export const isBackgroundRestricted = () =>
  native?.isBackgroundRestricted ? native.isBackgroundRestricted() : false;

/** Whether this build's tracking can keep Live at normal speed, so the choice is offered only where it's true. */
export const canChooseNormalSpeed = native?.getKeepNormalSpeed != null && native.setKeepNormalSpeed != null;
export const isNormalSpeedKept = (): boolean => native?.getKeepNormalSpeed?.() ?? false;
export async function setKeepNormalSpeed(on: boolean): Promise<void> {
  if (!native?.setKeepNormalSpeed) throw new Error("This build's tracking can't keep Live at normal speed yet");
  await native.setKeepNormalSpeed(on);
}

/** Starts tracking. Location permission, background location included, must already be granted. */
export const startTracking = () => need().start();
/** Stops tracking; `reason` is why, when the app stopped it for a permission, and is cleared by the next start. */
export const stopTracking = (reason: StoppedReason | null = null) =>
  need().stop(reason);
export const getTrackingStatus = () => need().getStatus();
export const getRecentPoints = (limit = 50) => need().getRecentPoints(limit);
/** The last accepted fix, read without touching stored points; a build without getLastPoint reads it from the status. */
export const getLastTrackedPoint = (): TrackedPoint | null => {
  const tracking = need();
  return tracking.getLastPoint ? tracking.getLastPoint() : tracking.getStatus().lastPoint;
};
/**
 * Waybi came to the front: if tracking is on, make sure it runs (Android may have ended it, with power saving for one)
 * and, after a long gap with no spot, get a fresh one at once rather than at the slow still-phone pace.
 */
export const resumeTracking = () => need().resume();
/** The server's silent push woke Waybi (src/tracking/quietCheck.ts): resume, counted as a push wake where it can be. */
export const resumeTrackingFromPush = () => {
  const n = need();
  return n.resumeFromPush ? n.resumeFromPush() : n.resume();
};
/**
 * Android: the quiet notification when power saving pauses sharing (Dec 29). Null where the phone has none (iOS,
 * older builds), so the setting isn't shown there.
 */
export const readPowerSaveNotice = (): boolean | null => native?.getPowerSaveNotice?.() ?? null;
export const savePowerSaveNotice = (on: boolean) => native?.setPowerSaveNotice?.(on);
/** When the person shares with someone, from `fromMs` until `untilMs` (Infinity for no end, a start of Infinity for never). */
export const setSharingWindow = (fromMs: number, untilMs: number) => native?.setSharingWindow?.(fromMs, untilMs);
/** What people see of the person from now on, for the always-on notification (src/tracking/sharingWindow.ts, `whoSees`). */
export const setWhoSees = (stretches: readonly { fromMs: number; sees: string; why: string | null }[]) =>
  native?.setWhoSees?.(JSON.stringify(stretches));
/** Where this phone's row in `waybi/devices` is, so tracking can mark there that it already notified its person. */
export const setDevicePath = (path: string | null) => native?.setDevicePath?.(path);
/** Asks for fresher spots until `untilMs`, as a viewer would; a time in the past ends it. */
export const setTrackingDemand = (untilMs: number) => need().setDemand(untilMs);
/**
 * Tells tracking whether to send Live until `untilMs`; the app renews it while it holds, and tracking turns Live off
 * by itself when it runs out. `pausedReason` says why it is slowed, for the sharer's and viewers' wording.
 */
export const setTrackingLive = (
  mode: LiveMode,
  untilMs: number,
  pausedReason: 'battery' | 'saver' | null = null,
) => need().setLive(mode, untilMs, mode === 'SLOWED' ? pausedReason : null);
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
 * Holds the phone's own uploads (points, the latest spot and Live) while a level change or break that shows a circle
 * less is still waiting to reach the server (src/data/pendingChoices.ts, #1832), so no spot taken after the choice
 * gets there first. Saved on the phone, so it holds across a restart until the app lifts it. Lifting it asks for an
 * upload straight away. `picks` are the waiting changes themselves ({cid, field, value, was, atMs}): on Android the
 * tracking sends them as soon as there's a signal, by the same rules as the app (src/data/pendingCases.json), so the
 * hold ends within moments even if Waybi stays closed. iOS uploads nothing until Waybi opens, so it keeps only the hold.
 */
export function holdTrackingUploads(held: boolean, uid: string | null = null, picks: readonly object[] = []) {
  native?.holdUploads?.(held, uid, picks.length > 0 ? JSON.stringify(picks) : null);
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

/** One time for each this long is plenty to see a stop of over an hour. */
const THIN_MS = 10 * 60_000;
/**
 * When spots were kept between two times, thinned, with both ends of every hole over 10 minutes. `getPointsBetween` gives
 * up to 20,000 whole points, which is slow to hand over each time Waybi opens (Dec 31).
 */
export const getSpotTimes = (fromMs: number, toMs: number): number[] =>
  native?.getSpotTimes
    ? native.getSpotTimes(fromMs, toMs, THIN_MS)
    : getPointsBetween(fromMs, toMs).map((point) => point.atMs);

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
