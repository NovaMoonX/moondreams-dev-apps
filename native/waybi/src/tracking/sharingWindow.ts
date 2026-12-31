// When the person shares with someone, for the phone's quiet power-saving notification (Dec 29): it never shows to
// someone Hidden everywhere or on a break everywhere. Worked out the way the server's job does (isSharing in
// functions/src/apps/waybi/quietPhones.ts): a circle at a level that sends spots with no break running, or a running
// one-to-one share. Pure, so scripts/checkSharingWindow.mjs runs it on a fixed clock.

/** Levels that keep a person's phone sending spots to a circle (Arrive & leave included: it still sends arrivals). */
const SENDS: ReadonlySet<string> = new Set(['stream', 'live', 'places']);

export type WindowMember = { level: string; breakUntil: number | null } | null;

/**
 * From when until when the person shares with someone, as of `nowMs`: `fromMs` is now (0) while they share, a break's
 * end when every sending circle is on a break, or Infinity when nothing sends (Hidden everywhere, in no circle).
 * `untilMs` is Infinity while a circle sends, else the end of the longest one-to-one share. Only the next stretch: the
 * app works it out again whenever any of these change.
 */
export function sharingWindow(
  members: readonly WindowMember[],
  directUntils: readonly number[],
  nowMs: number,
): { fromMs: number; untilMs: number } {
  const sending = members.filter(
    (m): m is NonNullable<WindowMember> => m !== null && SENDS.has(m.level),
  );
  const shareEnd = Math.max(0, ...directUntils.filter((u) => u > nowMs));
  if (sending.some((m) => m.breakUntil === null || m.breakUntil <= nowMs))
    return { fromMs: 0, untilMs: Infinity };
  if (shareEnd > 0) return { fromMs: 0, untilMs: shareEnd };
  if (sending.length > 0)
    return {
      fromMs: Math.min(...sending.map((m) => m.breakUntil as number)),
      untilMs: Infinity,
    };
  return { fromMs: Infinity, untilMs: 0 };
}

/** What anyone sees of the person: their spot on the map, only when they arrive and leave, or nothing. */
export type Sees = 'map' | 'places' | 'nobody';
/** Why nobody sees them: in no circle and no one-to-one share, Hidden from everyone, or on a break. */
export type Unseen = 'noCircle' | 'hidden' | 'break';
/** From `fromMs` on (0 is now), until the next stretch starts. */
export type Stretch = { fromMs: number; sees: Sees; why: Unseen | null };

const sending = (members: readonly NonNullable<WindowMember>[]) => members.filter((m) => SENDS.has(m.level));

const MAP: ReadonlySet<string> = new Set(['stream', 'live']);

/**
 * What people see of the person from now on, in order, for the always-on Android notification, which says what's true
 * right now (Nova, Dec 31, #2101). It's worked out ahead because a break can end, or a one-to-one share run out, while
 * Waybi is closed. The most anyone sees counts: Hidden from one circle and on the map for another is on the map. A
 * break with no end (`tillBackMs`) never brings a next stretch.
 */
export function whoSees(
  members: readonly WindowMember[],
  directUntils: readonly number[],
  nowMs: number,
  tillBackMs: number,
): Stretch[] {
  const inCircles = members.filter((m): m is NonNullable<WindowMember> => m !== null);
  const at = (ms: number): Omit<Stretch, 'fromMs'> => {
    const sends = sending(inCircles);
    const open = sends.filter((m) => m.breakUntil === null || m.breakUntil <= ms);
    if (directUntils.some((until) => until > ms) || open.some((m) => MAP.has(m.level))) return { sees: 'map', why: null };
    if (open.length > 0) return { sees: 'places', why: null };
    return { sees: 'nobody', why: inCircles.length === 0 ? 'noCircle' : sends.length > 0 ? 'break' : 'hidden' };
  };
  const changes = [...sending(inCircles).map((m) => m.breakUntil), ...directUntils]
    .filter((ms): ms is number => ms !== null && ms > nowMs && ms < tillBackMs)
    .sort((a, b) => a - b);
  return [nowMs, ...changes].reduce<Stretch[]>((all, ms) => {
    const next = at(ms);
    const last = all[all.length - 1];
    if (last && last.sees === next.sees && last.why === next.why) return all;
    return [...all, { fromMs: ms === nowMs ? 0 : ms, ...next }];
  }, []);
}
