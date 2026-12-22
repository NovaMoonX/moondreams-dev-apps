// What a viewer sees of someone sharing Live with them: which spot to draw, whether it shows **Live**, and why Live
// is slowed or paused. Pure, with type imports only, so scripts/checkLiveDot.mjs runs it on a fixed clock.
//
// "Live" shows while the record is under 15 seconds old when they're moving and under 90 seconds when they're still;
// after that the spot shows its age like anyone else's (owner, Dec 22). Ages are counted in the server's time on both
// ends, as in src/data/freshness.ts, so a phone clock set wrong never makes an old spot read as Live.
import type { Shows } from '../data/breakTimes';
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

/**
 * `waybi/stream/{uid}`: the spot (or none, while the phone has no fix yet), whether they're moving, a pause, and when
 * the server got it.
 */
export type LiveRecord = {
  spot: DotSpot | null;
  moving: boolean | null;
  pause: LivePause | null;
  updatedAt: number | null;
};

const PAUSES: readonly LivePause[] = ['battery', 'saver', 'closed', 'locationOff'];

/** A `waybi/stream/{uid}` value, or null when it is missing or holds neither a spot nor a pause. */
export function readLiveRecord(value: unknown): LiveRecord | null {
  if (typeof value !== 'object' || value === null) return null;
  const { lat, lon, accuracyM, atMs, updatedAt, moving, paused } = value as Record<string, unknown>;
  const hasSpot = typeof lat === 'number' && typeof lon === 'number' && typeof atMs === 'number';
  const pause = PAUSES.find((reason) => reason === paused) ?? null;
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
    pause,
    updatedAt: typeof updatedAt === 'number' ? updatedAt : null,
  };
}

const timeOf = ({ atMs, updatedAt }: DotSpot) => (updatedAt === null ? atMs : Math.min(atMs, updatedAt));

/**
 * - `spot`: the newer of the Live record's spot and the latest spot, so a Live record that stopped coming never hides
 *   a newer spot from On the map's record.
 * - `isLive`: show **Live** now (the Live record's own spot, under its window, with no pause).
 * - `liveUntilMs`: when **Live** gives way to the spot's age, so the screen redraws then.
 * - `slowed`: the phone is saving battery, so updates come every few minutes; `paused` (closed, location off) means none come.
 */
export type LiveDot = {
  spot: DotSpot | null;
  isLive: boolean;
  liveUntilMs: number | null;
  moving: boolean | null;
  pause: LivePause | null;
  slowed: boolean;
};

/** What to draw for someone sharing Live with the viewer, at `nowMs` in the server's time. */
export function readLiveDot(
  { live, latest }: { live: LiveRecord | null; latest: DotSpot | null },
  nowMs: number,
): LiveDot {
  const fromLive = live?.spot ?? null;
  const recordAt = fromLive !== null ? timeOf(fromLive) : (live?.updatedAt ?? null);
  // A Live record older than the latest spot is one the phone stopped writing: its pause and pace are out of date.
  const isCurrent = live !== null && (latest === null || recordAt === null || recordAt >= timeOf(latest));
  const pause = isCurrent ? live.pause : null;
  const moving = isCurrent ? live.moving : null;
  const usesLive = isCurrent && fromLive !== null;
  const spot = usesLive ? fromLive : latest;
  const windowMs = moving === false ? LIVE_STILL_MS : LIVE_MOVING_MS;
  const liveUntilMs = usesLive && pause === null ? timeOf(fromLive) + windowMs : null;
  const isLive = liveUntilMs !== null && nowMs < liveUntilMs;
  return {
    spot,
    isLive,
    liveUntilMs: isLive ? liveUntilMs : null,
    moving,
    pause,
    slowed: pause === 'battery' || pause === 'saver',
  };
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
