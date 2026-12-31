// What a viewer sees of someone sharing Live with them: which spot to draw, whether it shows **Live**, and why Live
// is slowed or paused. Pure, with type imports only, so scripts/checkLiveDot.mjs runs it on a fixed clock.
//
// "Live" shows while the record is under 15 seconds old when they're moving and under 90 seconds when they're still;
// after that the spot shows its age like anyone else's (owner, Dec 22). Ages are counted in the server's time on both
// ends, as in src/data/freshness.ts, so a phone clock set wrong never makes an old spot read as Live.
import type { Shows } from '../data/breakTimes';
import type { Freshness } from '../data/freshness';
import type { PauseReason } from './liveState';

/** Under this old, a Live record from someone moving shows as Live. */
export const LIVE_MOVING_MS = 15 * 1000;
/** Under this old, a Live record from someone sitting still shows as Live. */
export const LIVE_STILL_MS = 90 * 1000;
/** A dot glides to its next spot only when it is this close (about 2 km); a longer jump is drawn at once. */
export const GLIDE_MAX_DEGREES = 0.02;

/**
 * Which of a member's records a viewer reads for what the circle sees of them (`memberShows`): Live and On the map
 * read the latest spot, Live and a Go Live read the Live record, and a break or Nothing reads neither, so no dot is
 * left behind for them.
 */
export const readsFor = (shows: Shows) => ({
  spot: shows === 'live' || shows === 'spot',
  live: shows === 'live' || shows === 'goLive',
});

/** Why the phone isn't sending at the Live pace: slowed (battery) still sends, the rest stop. */
export type LivePause = PauseReason | 'closed' | 'locationOff';

/** A spot as the map draws it, the shape of `LiveSpot` in src/data/spots.ts. */
export type DotSpot = { lat: number; lon: number; accuracyM: number; atMs: number; updatedAt: number | null };

/** How the phone says they're getting around, sent only once its motion sensor has been sure of it for 30 seconds. */
export type Travel = 'walking' | 'running' | 'cycling' | 'vehicle';

/**
 * `waybi/stream/{uid}`: the spot (or none, while the phone has no fix yet), whether they're moving, a pause, and when
 * the server got it; their speed and how they're getting around, for the travel sign (`travelSign` below).
 */
export type LiveRecord = {
  spot: DotSpot | null;
  moving: boolean | null;
  /** Meters a second, as the phone measured it with the spot; null when it didn't. */
  speedMps: number | null;
  pause: LivePause | null;
  updatedAt: number | null;
  travel: Travel | null;
};

const PAUSES: readonly LivePause[] = ['battery', 'saver', 'closed', 'locationOff'];
const TRAVELS: readonly Travel[] = ['walking', 'running', 'cycling', 'vehicle'];

/** A Live record's `paused` value, or null when it has none (or one this version doesn't know). */
export const readPause = (value: unknown): LivePause | null => PAUSES.find((reason) => reason === value) ?? null;

/** A `waybi/stream/{uid}` value, or null when it is missing or holds neither a spot nor a pause. */
export function readLiveRecord(value: unknown): LiveRecord | null {
  if (typeof value !== 'object' || value === null) return null;
  const { lat, lon, accuracyM, atMs, updatedAt, moving, paused, speedMps, travel } = value as Record<string, unknown>;
  const hasSpot = typeof lat === 'number' && typeof lon === 'number' && typeof atMs === 'number';
  const pause = readPause(paused);
  if (!hasSpot && pause === null) return null;
  return {
    spot: hasSpot
      ? {
          lat,
          lon,
          accuracyM: typeof accuracyM === 'number' ? accuracyM : 0,
          atMs,
          updatedAt: typeof updatedAt === 'number' ? updatedAt : null,
        }
      : null,
    moving: typeof moving === 'boolean' ? moving : null,
    speedMps: hasSpot && typeof speedMps === 'number' && Number.isFinite(speedMps) && speedMps >= 0 ? speedMps : null,
    pause,
    updatedAt: typeof updatedAt === 'number' ? updatedAt : null,
    travel: TRAVELS.find((mode) => mode === travel) ?? null,
  };
}

/** When a spot was taken, in the server's time: a phone clock running fast never makes it newer than it is. */
export const timeOf = ({ atMs, updatedAt }: DotSpot) => (updatedAt === null ? atMs : Math.min(atMs, updatedAt));

/** Whether the Live record is the newest word: one older than the latest spot is one the phone stopped writing. */
export function liveIsCurrent(live: LiveRecord | null, latest: DotSpot | null): live is LiveRecord {
  if (live === null) return false;
  const recordAt = live.spot !== null ? timeOf(live.spot) : live.updatedAt;
  return latest === null || recordAt === null || recordAt >= timeOf(latest);
}

/**
 * - `current`: the Live record is still the one being written, so its `moving` and slow-down set the pace.
 * - `spot`: the newer of the Live record's spot and the latest spot, so a Live record that stopped coming never hides
 *   a newer spot from On the map's record.
 * - `isLive`: show **Live** now (the Live record's own spot, under its window, with no pause).
 * - `liveUntilMs`: when **Live** gives way to the spot's age, so the screen redraws then.
 * - `slowed`: the phone is saving battery, so updates come every few minutes; `paused` (closed, location off) means none come.
 */
export type LiveDot = {
  spot: DotSpot | null;
  /** The Live record is the one the phone is writing now (not older than the latest spot), so its pace counts. */
  current: boolean;
  isLive: boolean;
  liveUntilMs: number | null;
  moving: boolean | null;
  /** The Live record's speed, only while it is the current record. */
  speedMps: number | null;
  pause: LivePause | null;
  slowed: boolean;
};

/** What to draw for someone sharing Live with the viewer, at `nowMs` in the server's time. */
export function readLiveDot(
  { live, latest }: { live: LiveRecord | null; latest: DotSpot | null },
  nowMs: number,
): LiveDot {
  const fromLive = live?.spot ?? null;
  // A Live record older than the latest spot is one the phone stopped writing: its pause and pace are out of date.
  const isCurrent = liveIsCurrent(live, latest);
  const pause = isCurrent ? live.pause : null;
  const moving = isCurrent ? live.moving : null;
  const usesLive = isCurrent && fromLive !== null;
  const spot = usesLive ? fromLive : latest;
  const windowMs = moving === false ? LIVE_STILL_MS : LIVE_MOVING_MS;
  const liveUntilMs = usesLive && pause === null ? timeOf(fromLive) + windowMs : null;
  const isLive = liveUntilMs !== null && nowMs < liveUntilMs;
  return {
    spot,
    current: isCurrent,
    isLive,
    liveUntilMs: isLive ? liveUntilMs : null,
    moving,
    speedMps: usesLive ? live.speedMps : null,
    pause,
    slowed: pause === 'battery' || pause === 'saver',
  };
}

/** How long a dot takes to glide to its next spot when the time between spots isn't known (a first glide). */
export const GLIDE_MS = 800;
/** The longest a glide lasts: Live sends at least every 2 seconds while moving, so a longer gap is a late update. */
export const GLIDE_MAX_MS = 2_000;
/** The shortest glide, so two spots that arrive close together still read as a move. */
export const GLIDE_MIN_MS = 300;

/**
 * How long the dot glides to a spot it really received, from the time between that spot and the one before (their own
 * `atMs`): it fills the gap, so a dot sent every second moves on without stopping between spots, instead of gliding for
 * 0.8 s and standing still (Dec 28). It only ever glides toward a spot that came in, never ahead of it: when an update
 * is late, the dot stops where it last was. The guess ahead of #1785 isn't part of this.
 */
export function glideMsFor(gapMs: number | null): number {
  if (gapMs === null || !Number.isFinite(gapMs) || gapMs <= 0) return GLIDE_MS;
  return Math.min(Math.max(gapMs, GLIDE_MIN_MS), GLIDE_MAX_MS);
}
/**
 * How often a gliding dot is drawn again. iPhone moves the pin as a real view, so it can follow every frame; Android
 * draws pins into the map's own data (a symbol per pin), which the map lays out again on a worker each time a pin moves,
 * so 30 a second keeps the glide smooth without asking for redraws faster than they land.
 */
export const GLIDE_FRAME_MS = { ios: 1000 / 60, android: 1000 / 30 } as const;
/** A frame from the screen can come a little early; one that close to the next draw still draws. */
const FRAME_SLACK_MS = 4;

/**
 * What a glide does on a screen frame `elapsedMs` into it, having last drawn at `drawnAtMs` (null before the first):
 * draw the dot a share `t` of the way, or wait for the next frame. The last frame always draws the new spot.
 */
export function glideFrame(
  elapsedMs: number,
  drawnAtMs: number | null,
  frameMs: number,
  durationMs: number = GLIDE_MS,
): { draw: boolean; t: number; done: boolean } {
  const done = elapsedMs >= durationMs;
  const due = drawnAtMs === null || elapsedMs - drawnAtMs >= frameMs - FRAME_SLACK_MS;
  return { draw: done || due, t: Math.min(Math.max(elapsedMs, 0) / durationMs, 1), done };
}

/** Where a gliding dot is drawn a share `t` (0 to 1) of the way from `from` to `to`, easing out at the end. */
export function glideAt(from: [number, number], to: [number, number], t: number): [number, number] {
  const share = 1 - (1 - Math.min(Math.max(t, 0), 1)) ** 2;
  return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
}

/** Whether the dot glides from `from` to `to` rather than jumping: a short, real move. */
export function shouldGlide(from: [number, number], to: [number, number]): boolean {
  const far = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]));
  return far > 0 && far <= GLIDE_MAX_DEGREES;
}

/**
 * The line under a Live sharer's name: the pause or slow-down first (with `pausedLine`, src/live/liveCopy.ts), then
 * what they're doing while **Live** shows; null once it doesn't, so the row says what any other spot says.
 */
export function liveDetail(dot: LiveDot, pausedLine: (pause: LivePause) => string): string | null {
  if (dot.pause !== null) return pausedLine(dot.pause);
  if (!dot.isLive) return null;
  if (dot.moving === true) return 'On the move';
  if (dot.moving === false) return 'Staying put';
  return 'You see them move as it happens';
}

/**
 * A photo's part in its pin's look. "ready" only once the photo has loaded and the map has been ready for pins a moment:
 * a pin made before then (your own, at open, since your spot is known before the map's style has loaded) was pictured
 * with its initial and never again, while the list showed the photo (#2019's pictures, Dec 28). Going from "loading" to
 * "ready" makes the pin again, as a change of freshness does for everyone else's.
 */
export function pinPhotoLook(hasPhoto: boolean, loaded: boolean, mapReady: boolean): 'none' | 'loading' | 'ready' {
  if (!hasPhoto) return 'none';
  return loaded && mapReady ? 'ready' : 'loading';
}

/**
 * Whether a pin is made again when a photo inside it reports loaded: only the first time for that look, so the made-again
 * pin, whose photo reports loaded too, doesn't start a loop (src/map/pinRefresh.tsx `usePinRemake`).
 */
export function remakeAfterLoad(remadeAlready: boolean): { remake: boolean; remade: true } {
  return { remake: !remadeAlready, remade: true };
}

/**
 * What a pin's picture depends on. Android draws each pin into the map as a picture, and a change of look that only
 * changed its size used to be redrawn in place; going from Live (60pt) to an old spot (44pt) could leave the half-drawn
 * picture, a plain green dot with no letter, fade or clock (Dec 24, last-seen pictures), so an old spot looked like the
 * strongest pin on the map. Every change of freshness, badge, initial or photo now makes the pin again (src/map/LiveDotPin.tsx).
 */
export function pinLook({
  freshness,
  slowed,
  saving = false,
  name,
  photo = 'none',
  travel = null,
}: {
  freshness: Freshness;
  slowed: boolean;
  /** Their power saving is on, which has its own mark. */
  saving?: boolean;
  name: string | null;
  /** A photo turning ready makes the pin again, with the photo in it (src/map/photoReady.tsx). */
  photo?: 'none' | 'loading' | 'ready';
  /** How they're getting around, a sign on the pin (`travelSign` below). */
  travel?: Travel | null;
}) {
  return `${freshness}:${saving ? 'saving' : slowed ? 'slowed' : ''}:${name ?? ''}:${photo}:${travel ?? ''}`;
}

// The small sign on a person's pin for how they're getting around: walking, running, cycling or in a vehicle (owner,
// Dec 23, #1784). A wrong sign is worse than none, so it shows only when every check holds:
//
// 1-2. The phone sends `travel` only once its motion sensor has said that mode at high confidence for 30 seconds
//      without a break (the tracking core, modules/waybi-tracking).
// 3.   Their speed fits the mode: walking up to 5 mph, running 4 to 13, cycling 5 to 25, a vehicle over 15, or slower
//      once this trip already showed the vehicle sign, so stop-and-go traffic keeps it.
// 4.   The update is under 2 minutes old, in the server's time.
// 5.   The viewer sees them at Live or On the map (`showsTravel`), never at Arrive & leave or Nothing.
//
// scripts/checkTravelSign.mjs runs these on a fixed clock.

/** An update older than this shows no sign. */
export const TRAVEL_MAX_AGE_MS = 2 * 60 * 1000;
/** Metres a second to miles an hour. */
const MPH = 2.236936;

/**
 * The speeds, in mph, that fit each mode, ends included, except a vehicle, which must be over 15 mph unless this trip
 * already showed its sign.
 */
export const TRAVEL_MPH: Record<Travel, { min: number; max: number }> = {
  walking: { min: 0, max: 5 },
  running: { min: 4, max: 13 },
  cycling: { min: 5, max: 25 },
  vehicle: { min: 15, max: Infinity },
};

/** What a screen reader says for each sign. */
export const TRAVEL_LABEL: Record<Travel, string> = {
  walking: 'Walking',
  running: 'Running',
  cycling: 'Cycling',
  vehicle: 'In a vehicle',
};

/**
 * Whether the viewer may see the sign at all: wherever they read this person's Live record, so at Live, and during
 * any Look or Go Live whatever the level (owner, Dec 25: a Look always means the same thing). At On the map with no
 * Look the Live record doesn't open, so `travelSign` finds nothing current and shows none.
 */
export const showsTravel = (shows: Shows) => shows === 'live' || shows === 'spot' || shows === 'goLive';

/**
 * The sign to draw for someone, or null for none, at `nowMs` in the server's time. `prev` is the sign this pin showed
 * last, so a vehicle slowed by traffic keeps its sign; `latest` is their latest spot, since a Live record older than it
 * is one the phone stopped writing.
 */
export function travelSign(
  { live, latest }: { live: LiveRecord | null; latest: DotSpot | null },
  nowMs: number,
  prev: Travel | null,
): Travel | null {
  if (!liveIsCurrent(live, latest)) return null;
  const { spot, travel, speedMps, moving } = live;
  // Closed or location off: no more updates are coming, so the last one's mode may be over.
  const stopped = live.pause === 'closed' || live.pause === 'locationOff';
  if (spot === null || travel === null || speedMps === null || moving === false || stopped) return null;
  if (nowMs - timeOf(spot) >= TRAVEL_MAX_AGE_MS) return null;
  const mph = speedMps * MPH;
  const { min, max } = TRAVEL_MPH[travel];
  if (mph > max) return null;
  if (travel === 'vehicle') return mph > min || prev === 'vehicle' ? travel : null;
  return mph >= min ? travel : null;
}
