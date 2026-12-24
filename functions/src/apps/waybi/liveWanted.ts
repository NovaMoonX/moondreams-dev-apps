import type { MemberRecord } from './sharingGrants.js';

// What a person's own phone needs to keep Live going with Waybi closed (owner, Dec 23: Live stopped about 10 min
// after Android paused the app, so her partner saw her "20 minutes ago" while she was on Live). The server mirrors the
// person's own level, break and Go Live in each circle to `waybi/liveWanted/{uid}/{cid}`, which only that person reads.
// Their tracking service reads it about once an hour while Live runs and renews Live on a yes, so Live from a circle
// lasts until they change their level or take a break, not until the app next opens.

export type LiveWantedEntry = {
  level: MemberRecord['level'];
  breakUntil: number | null;
  goLiveUntil: number | null;
};

/** The mirror of one circle's member record, or null to remove it (they left, or the record isn't one). */
export const liveWantedEntry = (member: MemberRecord | null): LiveWantedEntry | null =>
  member === null
    ? null
    : {
        level: member.level,
        breakUntil: member.breakUntil,
        goLiveUntil: member.goLiveUntil,
      };

/**
 * Whether these entries want Live now, and when that may change by itself (a break or a Go Live ending), as the phone
 * works it out (Android's LiveCheck and src/live/liveState.ts `isLiveWanted`, circle part). Timed Live (a one-to-one
 * share, a Look) isn't here: the app gives it its own end.
 */
export function liveWantedNow(
  entries: LiveWantedEntry[],
  nowMs: number,
): { wanted: boolean; changesAtMs: number | null } {
  let wanted = false;
  const times: number[] = [];
  for (const e of entries) {
    const onBreak = e.breakUntil !== null && e.breakUntil > nowMs;
    if (e.breakUntil !== null && e.breakUntil > nowMs) times.push(e.breakUntil);
    if (e.goLiveUntil !== null && e.goLiveUntil > nowMs) times.push(e.goLiveUntil);
    if (e.level === 'nothing' || onBreak) continue;
    if (e.level === 'stream' || (e.goLiveUntil !== null && e.goLiveUntil > nowMs)) wanted = true;
  }
  return { wanted, changesAtMs: times.length === 0 ? null : Math.min(...times) };
}
