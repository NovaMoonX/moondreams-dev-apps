// Who looked at you today (#1771): what counts as looking at someone, decided on the viewer's phone, and how the list
// reads. The server decides whether a look is counted and whether it notifies (functions/src/apps/waybi/lookCount.ts).
// Pure, so scripts/checkLooked.mjs runs it (`npm run looked:check`).
//
// Owner, Dec 23 and 29: a pin seen while the map shows a whole state isn't a look at that person. The map must be about
// neighborhood close, and the pin fully on screen, away from the edges, for 5 seconds. Opening someone always counts,
// at any zoom. Each person counts once in 5 min at most, and the count starts over at midnight.

/** MapLibre zoom: a phone's screen shows about 2 miles across. A starting point to check on a phone. */
export const LOOK_MIN_ZOOM = 13;
/** The pin's middle is inside the middle 80% of the part of the map on show. */
export const LOOK_EDGE = 0.1;
/** How long a pin stays in clear view before it's a look, so opening Waybi or panning past someone isn't one. */
export const LOOK_AFTER_MS = 5_000;
/** The phone says it once per person in this time. The server holds the same limit. */
export const SAY_AGAIN_MS = 5 * 60 * 1000;

export type LookKind = 'seen' | 'opened';
type Point = { x: number; y: number };
/** The part of the map on show, clear of the top row and the people sheet (src/map/edgeMarkers.ts `visibleArea`). */
type Area = { left: number; top: number; right: number; bottom: number };

/** Whether a pin is in clear view: close enough, uncovered, and away from the edges. */
export function inClearView(pin: Point, area: Area, zoom: number): boolean {
  const [width, height] = [area.right - area.left, area.bottom - area.top];
  if (!(zoom >= LOOK_MIN_ZOOM) || width <= 0 || height <= 0) return false;
  return [(pin.x - area.left) / width, (pin.y - area.top) / height].every(
    (part) => part >= LOOK_EDGE && part <= 1 - LOOK_EDGE,
  );
}

/** When each person came into clear view. Someone who left it and came back starts over. */
export type InView = Record<string, number>;

export const stillInView = (before: InView, uids: string[], nowMs: number): InView =>
  Object.fromEntries(uids.map((uid) => [uid, before[uid] ?? nowMs]));

/** What the phone last said about each person: when, and when it last said they were opened. */
export type Said = Record<string, { at: number; openedAt?: number }>;

/**
 * Whether to tell the server about this look. Opening someone just after seeing their pin is still said, since only
 * opening can notify; the server counts the two as one.
 */
export function shouldSay(said: Said, uid: string, kind: LookKind, nowMs: number): boolean {
  const last = kind === 'opened' ? said[uid]?.openedAt : said[uid]?.at;
  return last === undefined || Math.abs(nowMs - last) >= SAY_AGAIN_MS;
}

export const afterSaying = (said: Said, uids: string[], kind: LookKind, nowMs: number): Said => ({
  ...said,
  ...Object.fromEntries(
    uids.map((uid) => [uid, { ...said[uid], at: nowMs, ...(kind === 'opened' ? { openedAt: nowMs } : {}) }]),
  ),
});

/** Who has now been looked at, and how long until the next one could be; null when nobody is in clear view. */
export function looksDue(inView: InView, said: Said, nowMs: number): { due: string[]; waitMs: number | null } {
  const waits = Object.entries(inView).map(([uid, since]) => {
    const again = said[uid] === undefined ? 0 : said[uid].at + SAY_AGAIN_MS;
    // A clock set back can't put the next look hours away.
    return { uid, wait: Math.min(Math.max(since + LOOK_AFTER_MS, again) - nowMs, SAY_AGAIN_MS) };
  });
  const later = waits.filter(({ wait }) => wait > 0).map(({ wait }) => wait);
  return {
    due: waits.flatMap(({ uid, wait }) => (wait <= 0 ? [uid] : [])).sort(),
    waitMs: waits.length === 0 ? null : later.length === waits.length ? Math.min(...later) : 0,
  };
}

/** `waybi/whoLooked/{me}/{viewer}`, as the server writes it. */
export type Looker = { uid: string; count: number };

/** The calendar day on this phone, as the server writes it: 2026-12-29. */
export function dayOf(ms: number): string {
  const at = new Date(ms);
  return [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
}

/** How long until the next midnight on this phone, whatever the length of the day. */
export function msToMidnight(ms: number): number {
  const at = new Date(ms);
  return new Date(at.getFullYear(), at.getMonth(), at.getDate() + 1).getTime() - ms;
}

/**
 * Who looked today, the most looks first. Someone I blocked is left out; someone who blocked me never is, so a block
 * can't be read from this list (docs/decisions/2026-12-28-waybi-blocking.md).
 */
export function lookersToday(value: unknown, today: string, iBlocked: (uid: string) => boolean): Looker[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value as Record<string, unknown>)
    .flatMap(([uid, record]): Looker[] => {
      const { day, count } = (typeof record === 'object' && record !== null ? record : {}) as Record<string, unknown>;
      return day === today && typeof count === 'number' && count >= 1 && !iBlocked(uid) ? [{ uid, count }] : [];
    })
    .sort((a, b) => b.count - a.count || (a.uid < b.uid ? -1 : 1));
}

export const timesWord = (count: number) => (count === 1 ? 'Once' : `${count} times`);

/** How many people show before **Show all**. */
export const LOOKERS_SHOWN = 5;

/** Where a tap on "Kai is looking at your spot" goes, or null for any other notification. */
export const lookedPathOf = (path: unknown): '/sharing' | null => (path === '/sharing' ? path : null);

export const TOLD_TITLE = 'Looking goes both ways';
export const TOLD_LINE = "When you look at someone's spot, they can see that you looked.";
