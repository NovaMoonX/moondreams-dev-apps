// A circle's level and a break from it (#1599; canvas "What a circle sees": TAKE A BREAK with 1 hour, Till morning
// and Till I'm back; "Family sees 'Taking a break' with no spot"). Pure, with no imports, so scripts/checkLevels.mjs
// runs it on a fixed clock. The rules and the sharing function already honour `breakUntil` per circle; these work out
// what to write and what each person sees.

/**
 * "Till I'm back" has no end time, so it is written as the latest time a Date can hold: the rules take any end time
 * after 0, the grant starts then, and the person ends it with **I'm back**.
 */
export const BREAK_TILL_BACK = 8_640_000_000_000_000;
/** The hour "Till morning" ends at, in the phone's own time zone. */
export const MORNING_HOUR = 7;

export type BreakChoice = 'hour' | 'tillMorning' | 'tillBack';

/** The phone's next local 7 AM strictly after `nowMs` (today's if it's still before 7, else tomorrow's). */
export function nextLocalMorning(nowMs: number, hour: number = MORNING_HOUR): number {
  const d = new Date(nowMs);
  const today = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour).getTime();
  return today > nowMs ? today : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, hour).getTime();
}

/** When a break picked now ends. */
export function breakEnd(choice: BreakChoice, nowMs: number, nextMorningMs: number): number {
  if (choice === 'hour') return nowMs + 60 * 60 * 1000;
  if (choice === 'tillMorning') return nextMorningMs;
  return BREAK_TILL_BACK;
}

/** Whether a break is running now. */
export const onBreak = (breakUntil: number | null, nowMs: number) => breakUntil !== null && breakUntil > nowMs;

/** Whether a running break has no end time: the screen says "until you're back", never a far-off date. */
export const breakIsOpenEnded = (breakUntil: number | null) => breakUntil !== null && breakUntil >= BREAK_TILL_BACK;

type Level = 'stream' | 'live' | 'places' | 'nothing';
type Member = { level: Level; breakUntil: number | null; goLive: { until: number } | null };

/**
 * What the rest of a circle sees of one member now, as the rules decide it: a break shows "Taking a break" with no
 * spot whatever the level (a Go Live included); Nothing shows nothing, even with a Go Live running; Live, or a running
 * Go Live from On the map, is `live` (the Live record and the latest spot both read); a running Go Live from Arrive &
 * leave is `goLive` (the Live record at `waybi/stream` reads, but the latest spot at `waybi/live` doesn't, since that
 * needs On the map or Live); otherwise the level stands.
 */
export type Shows = 'onBreak' | 'live' | 'goLive' | 'spot' | 'places' | 'nothing';
export function memberShows(m: Member, nowMs: number): Shows {
  if (onBreak(m.breakUntil, nowMs)) return 'onBreak';
  if (m.level === 'nothing') return 'nothing';
  const goingLive = m.goLive !== null && m.goLive.until > nowMs;
  if (m.level === 'stream' || (goingLive && m.level === 'live')) return 'live';
  if (goingLive) return 'goLive';
  return m.level === 'live' ? 'spot' : 'places';
}

/** Whether a circle sees where this person is on the map now, whatever the pace. */
export const showsSpot = (shows: Shows): boolean => shows === 'live' || shows === 'goLive' || shows === 'spot';

/** When what a member shows next changes on its own (a break or a Go Live ends), or null. */
export function memberChangesAt(m: Member, nowMs: number): number | null {
  const times = [m.breakUntil ?? 0, m.goLive?.until ?? 0].filter((t) => t > nowMs && t < BREAK_TILL_BACK);
  return times.length === 0 ? null : Math.min(...times);
}
