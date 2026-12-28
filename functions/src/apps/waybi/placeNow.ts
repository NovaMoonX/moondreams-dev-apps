import { circleHears, readVisit, type VisitAlertStore } from './visitAlerts.js';

// Which of a circle's places someone is at now, and since when, for "Here for 2 hr" when a circle member taps them on
// the map (owner, Dec 25: "Yes, that's fine"). Kept at `waybi/placeNow/{cid}/{uid}` as `{ pid, sinceMs }`, written only
// by the server from the person's own visits (#1707). The circle reads it only while the person shares arrivals with
// it and no break is running (checked again by the rules at read time, where someone they blocked is refused too, #1940); a break, going to Nothing or leaving the circle
// removes it, and so does leaving the place.

export type PlaceNow = { pid: string; sinceMs: number };

export interface PlaceNowStore extends VisitAlertStore {
  placeNow(cid: string, uid: string): Promise<unknown>;
}

export function readPlaceNow(value: unknown): PlaceNow | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  return typeof v.pid === 'string' && typeof v.sinceMs === 'number'
    ? { pid: v.pid, sinceMs: v.sinceMs }
    : null;
}

/** The writes one visit makes: for each of the person's circles, the new entry, `null` to remove it, or nothing. */
export async function planPlaceNow(
  store: PlaceNowStore,
  uid: string,
  visitId: string,
  raw: unknown,
  nowMs: number,
): Promise<Record<string, PlaceNow | null>> {
  const visit = readVisit(raw);
  if (!visit) return {};
  const hinted = Object.keys(visit.cids ?? {});
  const theirs = new Set(await store.circlesOf(uid));
  const cids = hinted.filter((cid) => theirs.has(cid));
  // A visit uploaded after a later one at the same place (a phone that was offline) says nothing about now.
  const later = await store.visitsAfter(uid, visitId);
  if (later.some((other) => readVisit(other)?.pid === visit.pid)) return {};
  const writes: Record<string, PlaceNow | null> = {};
  for (const cid of cids) {
    const current = readPlaceNow(await store.placeNow(cid, uid));
    if (current && current.sinceMs > visit.atMs) continue;
    if (visit.kind === 'left') {
      if (current?.pid === visit.pid) writes[cid] = null;
      continue;
    }
    if (await circleHears(store, uid, cid, visit, nowMs))
      writes[cid] = { pid: visit.pid, sinceMs: visit.atMs };
  }
  return writes;
}

/** Whether a member record still lets the circle see where the person is: in it, sharing arrivals, and not on a break. */
export function stillShared(member: unknown, nowMs: number): boolean {
  if (!member || typeof member !== 'object') return false;
  const m = member as Record<string, unknown>;
  if (m.level !== 'stream' && m.level !== 'live' && m.level !== 'places')
    return false;
  return !(typeof m.breakUntil === 'number' && m.breakUntil > nowMs);
}
