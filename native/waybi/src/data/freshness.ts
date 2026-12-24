// How fresh a person's spot is: the one copy of the thresholds, which the map, its people list and the person page
// all read. Ages are counted in the server's time on both ends (spotTimeMs, and the viewer's clock corrected by the
// database's offset), so a phone clock set wrong never makes an old spot read as Live. Pure, with no imports, so
// scripts/checkFreshness.mjs runs it on a fixed clock.
//
// Live is only for someone on the Live sharing level, and only while their updates keep arriving; everyone else
// shows their spot's age, however new it is (owner, Dec 21: https://claude.ai/artifact/JmKRt5ZhEu1kMZgRqb3313).
// The map works out Live from the Live record itself (`src/live/liveDot.ts`, 15 seconds moving, 90 still) and passes
// `isLiveLevel: false` here for the age; other screens still pass false until they read that record.

/** Whether the person shares at the Live level (none can yet, so always false for now). */
export type LiveLevel = {
  isLiveLevel: boolean;
  pace?: Pace;
  /** The phone said it's still and sends again only once it moves (an iPhone at rest): its spot may be quiet for hours. */
  stillQuiet?: boolean;
};

/** Up to this old, a spot from someone on the Live level shows as Live; anyone else's shows its age. */
export const LIVE_MS = 2 * 60 * 1000;
/**
 * How often a person's phone sends at the moment of their last spot, which sets how long a quiet phone may stay quiet
 * before the screens say **Last seen** (owner, Dec 25: "if it goes a while without transmitting when one would normally
 * expect it to transmit, then it should say last seen"). The viewer reads it from what it already has: the Live record's
 * `moving` and slow-down, and the tracking mode every phone writes on its latest spot (`waybi/live/{uid}/mode`).
 * - `liveMoving`: Live, moving: sends every 2 seconds.
 * - `liveStill`: Live, sitting still: sends every minute.
 * - `slowed`: Live slowed to save battery: sends about every 5 minutes.
 * - `moving`: On the map (or Live whose record stopped coming) while moving: uploads about every 5 minutes, sometimes late.
 * - `still`: anyone sitting still, or unknown: an Android phone keeps a heartbeat every 15 to 20 minutes.
 */
export type Pace = 'liveMoving' | 'liveStill' | 'slowed' | 'moving' | 'still';

/**
 * Up to this old, a spot is recent, where they most likely are; past it, the screens say **Last seen**, never as if it
 * were where they are now (Dec 24: Nova's partner showed at a truck stop for 17 hours while home). Owner's marks, Dec 25.
 * `moving` is 20 minutes, not 15: On the map uploads can land 5 to 19 minutes late, and the trip logs gave about 10 false
 * alarms in 9 hours at 15 and 1 at 20 (Nova OK'd 20, Dec 25). `still` stays 45 minutes so one late heartbeat never raises a false alarm; once the Doze fix (#1750) keeps heartbeats
 * on time overnight it could come down to about 30. A still iPhone sends only when it moves, so it can rightly stay quiet
 * longer: until its phone says when to expect the next spot, an iPhone's old spot reads Last seen too.
 */
export const RECENT_MS: Record<Pace, number> = {
  liveMoving: 2 * 60 * 1000,
  liveStill: 5 * 60 * 1000,
  slowed: 15 * 60 * 1000,
  moving: 20 * 60 * 1000,
  still: 45 * 60 * 1000,
};

/** The pace of a person whose pace the screen can't tell: sitting still, the longest wait. */
export const UNKNOWN_PACE: Pace = 'still';

/**
 * The pace from what the viewer can read: `liveMoving` (the Live record's own moving, only while that record is the
 * current one), whether Live is slowed or stopped (Waybi closed, location off: the Live pace no longer applies, and
 * the row keeps its own words for why), and the latest spot's tracking mode ("MOVING" while a trip runs).
 */
export function readPace({
  liveCurrent,
  liveMoving,
  slowed,
  liveStopped = false,
  spotMode,
}: {
  liveCurrent: boolean;
  liveMoving: boolean | null;
  slowed: boolean;
  liveStopped?: boolean;
  spotMode: string | null;
}): Pace {
  if (liveCurrent && !liveStopped) {
    if (slowed) return 'slowed';
    return liveMoving === true ? 'liveMoving' : 'liveStill';
  }
  return spotMode === 'MOVING' ? 'moving' : 'still';
}

export const GETTING_OLD_MS = 3 * 60 * 60 * 1000;

/**
 * A still iPhone (`stillQuiet`) shows its spot's age, not Last seen, for this long (Nova, Dec 27: "let's go with 24
 * hours"). It covers a night at home; a phone that dies there looks fine for up to this long, unless someone taps.
 */
export const STILL_QUIET_MS = 24 * 60 * 60 * 1000;

/**
 * - `live`: someone on the Live level, with a spot from the last two minutes.
 * - `recent`: older, still where they most likely are.
 * - `gettingOld`: their phone has been quiet longer than its pace allows (`RECENT_MS`): **Last seen**, with a faded pin.
 * - `lastKnown`: only where they were last seen, hours or days ago.
 * - `break`: taking a break from this circle; nothing about where they are.
 * - `none`: no spot to show (not shared with this circle, or none sent yet).
 */
export type Freshness = 'live' | 'recent' | 'gettingOld' | 'lastKnown' | 'break' | 'none';

/**
 * When a spot was taken, in the server's time: the phone's own time, unless that is later than when the spot reached
 * the server (a phone clock running ahead), which it can't truly be.
 */
export function spotTimeMs({ atMs, updatedAt }: { atMs: number; updatedAt: number | null }): number {
  return updatedAt === null ? atMs : Math.min(atMs, updatedAt);
}

/** How old a spot taken at `atMs` is at `nowMs`; a phone clock a little ahead never makes an age below zero. */
export function spotAgeMs(atMs: number, nowMs: number): number {
  return Math.max(0, nowMs - atMs);
}

/** How fresh a spot taken at `atMs` is at `nowMs`, or `none` when there is no spot. Only the Live level reads `live`. */
export function readFreshness(atMs: number | null, nowMs: number, { isLiveLevel, pace, stillQuiet = false }: LiveLevel): Freshness {
  if (atMs === null) return 'none';
  const age = spotAgeMs(atMs, nowMs);
  if (isLiveLevel && age <= LIVE_MS) return 'live';
  if (age <= RECENT_MS[pace ?? UNKNOWN_PACE]) return 'recent';
  // A still iPhone rightly sends nothing until it moves: its spot shows its age with no Last seen, up to 24 hours.
  if (stillQuiet && age <= STILL_QUIET_MS) return 'recent';
  if (age <= GETTING_OLD_MS) return 'gettingOld';
  return 'lastKnown';
}

/** A person's freshness in one circle: a break running at `nowMs` hides the spot whatever its age. */
export function personFreshness(
  { atMs, breakUntil, isLiveLevel, pace, stillQuiet }: { atMs: number | null; breakUntil: number | null } & LiveLevel,
  nowMs: number,
): Freshness {
  if (breakUntil !== null && breakUntil > nowMs) return 'break';
  return readFreshness(atMs, nowMs, { isLiveLevel, pace, stillQuiet });
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The first moment after `nowMs` when a spot taken at `atMs` shows differently: a new freshness or a new age. */
export function nextChangeAtMs(atMs: number, nowMs: number, { isLiveLevel, pace, stillQuiet = false }: LiveLevel): number {
  const age = spotAgeMs(atMs, nowMs);
  const step = age < HOUR ? MINUTE : age < DAY ? HOUR : DAY;
  const nextAge = (Math.floor(age / step) + 1) * step;
  const recent = RECENT_MS[pace ?? UNKNOWN_PACE];
  const limits = [...(isLiveLevel ? [LIVE_MS] : []), recent, GETTING_OLD_MS, ...(stillQuiet ? [STILL_QUIET_MS] : [])];
  const nextThreshold = limits.map((limit) => limit + 1).find((limit) => limit > age);
  return atMs + Math.min(nextAge, nextThreshold ?? Infinity);
}

/** A spot's age in the list's words: "Just now", "4 min ago", "1 hr ago", "2 days ago". */
export function formatAge(atMs: number, nowMs: number): string {
  const age = spotAgeMs(atMs, nowMs);
  if (age < MINUTE) return 'Just now';
  if (age < HOUR) return `${Math.floor(age / MINUTE)} min ago`;
  if (age < DAY) return `${Math.floor(age / HOUR)} hr ago`;
  const days = Math.floor(age / DAY);
  return days === 1 ? '1 day ago' : `${days} days ago`;
}

/** A moment with its date, for words kept outside Waybi (a pin in another map app): "Dec 22, 8:20 AM". */
export function formatSeenAt(ms: number): string {
  const at = new Date(ms);
  return `${at.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

/** A moment in the phone's own time: "8:20 AM" today, "Mon 8:20 PM" this week, "Dec 3" before that. */
export function formatClock(ms: number, nowMs: number): string {
  const at = new Date(ms);
  const time = at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (at.toDateString() === new Date(nowMs).toDateString()) return time;
  if (Math.abs(nowMs - ms) < 6 * DAY) return `${at.toLocaleDateString([], { weekday: 'short' })} ${time}`;
  return at.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
