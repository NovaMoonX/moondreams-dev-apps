// How fresh a person's spot is: the one copy of the thresholds, which the map, its people list and the person page
// all read. Ages are counted in the server's time on both ends (spotTimeMs, and the viewer's clock corrected by the
// database's offset), so a phone clock set wrong never makes an old spot read as Live. Pure, with no imports, so
// scripts/checkFreshness.mjs runs it on a fixed clock.

// TODO(owner): Live is 2 minutes, but the tracker uploads every 5 and keeps a point every 15 when still; waiting on
// the owner's pick of thresholds (open question on the map PR).
/** Up to this old, a spot shows as Live. A phone on the move sends a spot every few seconds to a minute. */
export const LIVE_MS = 2 * 60 * 1000;
/**
 * Up to this old, a spot is recent: a phone sitting still keeps one point every 15 minutes and sends it in a batch,
 * so a person at home all afternoon lands here, never as getting old. Matches the tracking core's `staleAfterMs`.
 */
export const RECENT_MS = 20 * 60 * 1000;
/** Up to this old, a spot is getting old (a dashed amber ring); past it, it is only where they were last seen. */
export const GETTING_OLD_MS = 3 * 60 * 60 * 1000;

/**
 * - `live`: a spot from the last two minutes.
 * - `recent`: older, still where they most likely are.
 * - `gettingOld`: their phone hasn't sent a spot in a while.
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

/** How fresh a spot taken at `atMs` is at `nowMs`, or `none` when there is no spot. */
export function readFreshness(atMs: number | null, nowMs: number): Freshness {
  if (atMs === null) return 'none';
  const age = spotAgeMs(atMs, nowMs);
  if (age <= LIVE_MS) return 'live';
  if (age <= RECENT_MS) return 'recent';
  if (age <= GETTING_OLD_MS) return 'gettingOld';
  return 'lastKnown';
}

/** A person's freshness in one circle: a break running at `nowMs` hides the spot whatever its age. */
export function personFreshness(
  { atMs, breakUntil }: { atMs: number | null; breakUntil: number | null },
  nowMs: number,
): Freshness {
  if (breakUntil !== null && breakUntil > nowMs) return 'break';
  return readFreshness(atMs, nowMs);
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The first moment after `nowMs` when a spot taken at `atMs` shows differently: a new freshness or a new age. */
export function nextChangeAtMs(atMs: number, nowMs: number): number {
  const age = spotAgeMs(atMs, nowMs);
  const step = age < HOUR ? MINUTE : age < DAY ? HOUR : DAY;
  const nextAge = (Math.floor(age / step) + 1) * step;
  const nextThreshold = [LIVE_MS, RECENT_MS, GETTING_OLD_MS].map((limit) => limit + 1).find((limit) => limit > age);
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

/** A moment in the phone's own time: "8:20 AM" today, "Mon 8:20 PM" this week, "Dec 3" before that. */
export function formatClock(ms: number, nowMs: number): string {
  const at = new Date(ms);
  const time = at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (at.toDateString() === new Date(nowMs).toDateString()) return time;
  if (Math.abs(nowMs - ms) < 6 * DAY) return `${at.toLocaleDateString([], { weekday: 'short' })} ${time}`;
  return at.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
