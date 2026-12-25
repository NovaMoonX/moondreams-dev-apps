import { type MemberRecord, readMemberRecord } from './sharingGrants.js';
import type { SharingLog, SharingStore } from './sharingSync.js';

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

/** How many times one run writes the mirror before it gives up on it settling (each round reads the record twice). */
export const LIVE_WANTED_ROUNDS = 5;

const sameEntry = (a: LiveWantedEntry | null, b: LiveWantedEntry | null) =>
  a === null || b === null
    ? a === b
    : a.level === b.level && a.breakUntil === b.breakUntil && a.goLiveUntil === b.goLiveUntil;

/**
 * Writes `waybi/liveWanted/{uid}/{cid}` from the member record as it is now, not as the event that started the run
 * saw it. Two changes close together (Live, then Hidden a few seconds later) start two runs that can finish in either
 * order, so a run that wrote the event's value could leave the older choice in the mirror until the next change. Here
 * each run reads the record, writes the mirror, then reads the record again, and goes round once more if it changed
 * meanwhile. So whichever run ends last leaves the newest choice. Gives up after LIVE_WANTED_ROUNDS and logs it; the
 * next change to that record starts a run that tries again.
 */
export async function syncLiveWanted(
  store: Pick<SharingStore, 'read' | 'write'>,
  cid: string,
  uid: string,
  log: SharingLog,
): Promise<boolean> {
  const memberPath = `waybi/circles/${cid}/members/${uid}`;
  const entryNow = async () => liveWantedEntry(readMemberRecord(await store.read(memberPath)));
  for (let round = 0; round < LIVE_WANTED_ROUNDS; round++) {
    const entry = await entryNow();
    await store.write(`waybi/liveWanted/${uid}/${cid}`, entry);
    if (sameEntry(entry, await entryNow())) return true;
  }
  log.warn('waybi.liveWanted.unsettled', { cid, uid, rounds: LIVE_WANTED_ROUNDS });
  return false;
}
