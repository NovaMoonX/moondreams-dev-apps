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
