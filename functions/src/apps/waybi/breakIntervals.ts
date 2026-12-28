// The breaks a person took, kept on the server so the day history others read can leave that time out (owner, Dec 22:
// "Respect "taking a break" as well"). A member record holds only the running break's end (`breakUntil`), which is
// gone once it passes or is ended early, so the sharing trigger writes each break as it sees it start, move or end:
// `waybi/breaks/{uid}/{cid}/{startMs}` = its end. No client reads or writes them (rules). Each is kept 30 days after
// it ends, the window of day history, and removed by the next write here or by the history function.

import type { SharingStore } from './sharingSync.js';

/** How long a break is kept after it ends: the 30 days of day history. */
export const BREAKS_KEPT_MS = 30 * 86_400_000;

/** One break from one circle: [startMs, endMs). */
export type BreakInterval = { cid: string; startMs: number; endMs: number };

const KEY = /^\d{1,15}$/;

const breaksPath = (uid: string, cid: string) => `waybi/breaks/${uid}/${cid}`;

/** A stored `waybi/breaks/{uid}` value as intervals; anything else in it is skipped. */
export function readBreaks(value: unknown): BreakInterval[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([cid, starts]) =>
      typeof starts === 'object' && starts !== null
        ? Object.entries(starts as Record<string, unknown>).flatMap(
            ([start, end]) =>
              KEY.test(start) && typeof end === 'number' && end > Number(start)
                ? [{ cid, startMs: Number(start), endMs: end }]
                : [],
          )
        : [],
  );
}

/** The latest time a Date holds: a cut that runs until the person changes their level back. */
export const OPEN_CUT_MS = 8_640_000_000_000_000;

/**
 * Until when the day others read is cut for this circle, from the member record now: while the person shares less than
 * On the map there (Arrive & leave or Hidden), the whole time is cut, since only Live and On the map show where someone
 * goes (owner, Dec 23); otherwise their break's end, or null with none. A day never shows more than the level allowed
 * at that moment, so moving to Live later doesn't open up the hours before. Recorded with the breaks (`recordBreak`).
 */
export function dayCutUntil(record: { level: string; breakUntil: number | null } | null): number | null {
  if (!record) return null;
  if (record.level !== 'stream' && record.level !== 'live') return OPEN_CUT_MS;
  return record.breakUntil;
}

/** The span whose shared days changed, so the history function cuts them again; null when nothing moved. */
export type BreakChange = { fromMs: number; toMs: number } | null;

/**
 * After a member record is written: `breakUntil` is the record's break end now (null when it has none or the record is
 * gone). A break that starts is kept from `nowMs`; one that is moved keeps its start with the new end; one ended early
 * (or by leaving the circle) ends at `nowMs`. The running break is the newest one whose end is still ahead. Breaks
 * ended more than `BREAKS_KEPT_MS` ago are removed in the same pass. Rerunning with the same record writes nothing.
 */
export async function recordBreak(
  store: SharingStore,
  uid: string,
  cid: string,
  breakUntil: number | null,
  nowMs: number,
): Promise<BreakChange> {
  const path = breaksPath(uid, cid);
  const kept = readBreaks({ [cid]: await store.read(path) });
  const running = kept
    .filter(({ startMs, endMs }) => startMs <= nowMs && endMs > nowMs)
    .sort((a, b) => b.startMs - a.startMs)[0];
  const onBreak = breakUntil !== null && breakUntil > nowMs;
  let change: BreakChange = null;
  if (running && running.endMs !== (onBreak ? breakUntil : nowMs)) {
    const endMs = onBreak ? (breakUntil as number) : nowMs;
    await store.write(`${path}/${running.startMs}`, endMs);
    change = {
      fromMs: running.startMs,
      toMs: Math.max(running.endMs, endMs),
    };
  } else if (!running && onBreak) {
    await store.write(`${path}/${nowMs}`, breakUntil);
    change = { fromMs: nowMs, toMs: breakUntil as number };
  }
  const old = kept.filter(({ endMs }) => endMs < nowMs - BREAKS_KEPT_MS);
  await Promise.all(
    old.map(({ startMs }) => store.write(`${path}/${startMs}`, null)),
  );
  return change;
}
