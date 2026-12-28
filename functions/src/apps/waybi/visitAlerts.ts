// Turns one recorded visit (an arrival at or departure from a place, `waybi/visits/{uid}/{visitId}`, written once by the
// person's phone, #1707) into push messages for the people who asked to hear about it (#1606). Pure, with a store, so
// scripts/checks/waybiVisitAlerts.ts runs it on a fixed clock.
//
// Who hears is checked now, at send time, never from the visit's own `cids` hint: for each circle the person is in,
// the place must still be one of the circle's places, the person must still share at least Arrive & leave there with
// no break running, and they must not have turned off "People can hear when I'm here" for that place in that circle.
// Then only circle members who turned on alerts for this person and place hear, for the kind they chose.
// The owner's choices, each in one constant or one function:
// - who hears: only people who opted in per person and place (`wantsAlert`);
// - late visits (owner, Dec 28, to "a phone that was off can send one late, with the real time, and none after 3
//   hours"): one more than 5 minutes late says when it happened (`SAY_TIME_AFTER_MS`), and one more than 3 hours late
//   is kept but not pushed (`LATE_AFTER_MS`).

import type { WaybiPush } from './waybiPush.js';

export const LATE_AFTER_MS = 3 * 60 * 60 * 1000;
export const SAY_TIME_AFTER_MS = 5 * 60 * 1000;
/** How long an alert that is on time may wait to reach a phone before it's no longer news. */
const ON_TIME_TTL_S = 30 * 60;
/** Levels that let a circle hear when someone comes and goes (Live, On the map, Arrive & leave). */
const HEARS_VISITS: ReadonlySet<string> = new Set(['stream', 'live', 'places']);

export type Visit = {
  kind: 'arrived' | 'left';
  atMs: number;
  pid: string;
  cids?: Record<string, unknown>;
  /** The phone's clock when it uploaded the visit (#1707). */
  sentAtMs?: number;
  /** The server's clock when the visit was written. */
  recordedAt?: number;
};

export type AlertChoice = { arrive?: unknown; leave?: unknown } | null;

export type VisitAlertStore = {
  /** The circles the person is in now (`waybi/userCircles/{uid}` keys). */
  circlesOf(uid: string): Promise<string[]>;
  /** The member record (`level`, `breakUntil`), or null if they're not in it. */
  member(
    cid: string,
    uid: string,
  ): Promise<{ level?: unknown; breakUntil?: unknown } | null>;
  /** Everyone in the circle now. */
  memberIds(cid: string): Promise<string[]>;
  /** The circle's place (`name`), or null. */
  circlePlace(cid: string, pid: string): Promise<{ name?: unknown } | null>;
  /** True when the person turned off "People can hear when I'm here" for this place in this circle. */
  isQuiet(uid: string, cid: string, pid: string): Promise<boolean>;
  /** What `viewer` asked to hear about `owner` at `pid` (`waybi/alertsFor/{viewer}/{owner}/{pid}`). */
  alertChoice(viewer: string, owner: string, pid: string): Promise<AlertChoice>;
  /** The viewer's time zone as their phone last saved it (`waybi/history/{uid}/zone`), for a late alert's time. */
  zoneOf?(uid: string): Promise<string | null>;
};

export type VisitAlertPlan =
  | { send: false; reason: 'late' | 'bad' | 'noCircle' | 'nobodyAsked' }
  | {
      send: true;
      to: Array<{ uid: string; placeName: string; zone: string | null }>;
      /** How old the visit is now, free of the phone's clock (`visitAgeMs`). */
      ageMs: number;
    };

export function readVisit(value: unknown): Visit | null {
  const v = value as Partial<Visit> | null;
  if (!v || (v.kind !== 'arrived' && v.kind !== 'left')) return null;
  if (typeof v.atMs !== 'number' || typeof v.pid !== 'string') return null;
  return {
    kind: v.kind,
    atMs: v.atMs,
    pid: v.pid,
    cids: v.cids,
    ...(typeof v.sentAtMs === 'number' ? { sentAtMs: v.sentAtMs } : {}),
    ...(typeof v.recordedAt === 'number' ? { recordedAt: v.recordedAt } : {}),
  };
}

/**
 * How old the visit is, free of the phone's clock being off: the time it waited on the phone, by the phone's own
 * clock (`sentAtMs - atMs`), plus the time since the server wrote it. Without `sentAtMs`, the server's clock against
 * the phone's, with a phone running fast counted as just now.
 */
export function visitAgeMs(visit: Visit, nowMs: number): number {
  if (visit.sentAtMs === undefined) return Math.max(0, nowMs - visit.atMs);
  const sinceRecorded =
    visit.recordedAt === undefined ? 0 : Math.max(0, nowMs - visit.recordedAt);
  return Math.max(0, visit.sentAtMs - visit.atMs) + sinceRecorded;
}

/** The owner's pick waiting (Dec 22): a viewer hears only the kinds they turned on for this person and place. */
export function wantsAlert(choice: AlertChoice, kind: Visit['kind']): boolean {
  return (kind === 'arrived' ? choice?.arrive : choice?.leave) === true;
}

/** Whether this circle may hear about the visit now, and what it calls the place. */
async function circleHears(
  store: VisitAlertStore,
  uid: string,
  cid: string,
  visit: Visit,
  nowMs: number,
) {
  const [place, member, quiet] = await Promise.all([
    store.circlePlace(cid, visit.pid),
    store.member(cid, uid),
    store.isQuiet(uid, cid, visit.pid),
  ]);
  if (!place || !member || quiet) return null;
  if (typeof member.level !== 'string' || !HEARS_VISITS.has(member.level))
    return null;
  // A break running when they got there, or now, keeps it quiet: a late upload never leaks a visit made on a break.
  if (
    typeof member.breakUntil === 'number' &&
    member.breakUntil > Math.min(visit.atMs, nowMs)
  )
    return null;
  return {
    cid,
    placeName:
      typeof place.name === 'string' && place.name.length > 0
        ? place.name
        : 'a place',
  };
}

export async function planVisitAlert(
  store: VisitAlertStore,
  uid: string,
  raw: unknown,
  nowMs: number,
): Promise<VisitAlertPlan> {
  const visit = readVisit(raw);
  if (!visit) return { send: false, reason: 'bad' };
  const ageMs = visitAgeMs(visit, nowMs);
  if (ageMs > LATE_AFTER_MS) return { send: false, reason: 'late' };
  const circles = await store.circlesOf(uid);
  const hearing = (
    await Promise.all(
      circles.map((cid) => circleHears(store, uid, cid, visit, nowMs)),
    )
  ).filter((c): c is { cid: string; placeName: string } => c !== null);
  if (hearing.length === 0) return { send: false, reason: 'noCircle' };
  // Each viewer reads the place by the name a circle they're in gives it, never another circle's name for it.
  const members = await Promise.all(
    hearing.map(async (c) => ({ ...c, ids: await store.memberIds(c.cid) })),
  );
  const nameFor = new Map<string, string>();
  members.forEach(({ ids, placeName }) =>
    ids.forEach((v) => {
      if (v !== uid && !nameFor.has(v)) nameFor.set(v, placeName);
    }),
  );
  const asked = await Promise.all(
    [...nameFor].map(async ([v, placeName]) =>
      wantsAlert(await store.alertChoice(v, uid, visit.pid), visit.kind)
        ? { uid: v, placeName }
        : null,
    ),
  );
  const chosen = asked.filter(
    (v): v is { uid: string; placeName: string } => v !== null,
  );
  if (chosen.length === 0) return { send: false, reason: 'nobodyAsked' };
  // The time zone matters only for a late one, which says when it happened.
  const late = ageMs > SAY_TIME_AFTER_MS;
  const to = await Promise.all(
    chosen.map(async (v) => ({
      ...v,
      zone: late && store.zoneOf ? await store.zoneOf(v.uid) : null,
    })),
  );
  return { send: true, to, ageMs };
}

/** People grouped by the name they know the place by and their time zone, one push per group. */
export function byPlaceName(
  to: Array<{ uid: string; placeName: string; zone?: string | null }>,
): Map<string, { placeName: string; zone: string | null; uids: string[] }> {
  return to.reduce((m, { uid, placeName, zone = null }) => {
    const key = JSON.stringify([placeName, zone]);
    const group = m.get(key) ?? { placeName, zone, uids: [] };
    return m.set(key, { ...group, uids: [...group.uids, uid] });
  }, new Map<string, { placeName: string; zone: string | null; uids: string[] }>());
}

/** "3:42 PM" in `zone` (or "yesterday at 11:58 PM"), or null when the zone can't be used. */
function clockIn(zone: string, atMs: number, nowMs: number): string | null {
  try {
    const time = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hour: 'numeric',
      minute: '2-digit',
    }).format(atMs);
    const day = (ms: number) =>
      new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        dateStyle: 'short',
      }).format(ms);
    return day(atMs) === day(nowMs) ? time : `yesterday at ${time}`;
  } catch {
    return null;
  }
}

/** When a late visit happened, in the viewer's words: their clock time, or how long ago without a time zone. */
export function lateLine(
  ageMs: number,
  nowMs: number,
  zone: string | null,
): string {
  const atMs = nowMs - ageMs;
  const clock = zone ? clockIn(zone, atMs, nowMs) : null;
  if (clock)
    return clock.startsWith('yesterday')
      ? `This was ${clock}.`
      : `This was at ${clock}.`;
  const min = Math.max(1, Math.round(ageMs / 60_000));
  if (min < 60) return `This was ${min} min ago.`;
  const hours = Math.round(min / 60);
  return `This was about ${hours} ${hours === 1 ? 'hour' : 'hours'} ago.`;
}

/** The words of the push: "Kai arrived at Home" / "Kai left Home", with the time in the person's words left to the app. */
export function visitPush(
  personName: string,
  ownerUid: string,
  visit: Visit,
  placeName: string,
  when: { ageMs: number; nowMs: number; zone: string | null } = {
    ageMs: 0,
    nowMs: 0,
    zone: null,
  },
): WaybiPush {
  const who = personName.trim() || 'Someone';
  // More than 5 minutes late (a phone that was off or offline): say when it happened, and where they are now.
  if (when.ageMs > SAY_TIME_AFTER_MS)
    return {
      title:
        visit.kind === 'arrived'
          ? `${who} arrived at ${placeName}`
          : `${who} left ${placeName}`,
      body: `${lateLine(when.ageMs, when.nowMs, when.zone)} Tap to see where they are now.`,
      path: `/person/${ownerUid}`,
      collapseKey: `visit-${ownerUid.slice(0, 24)}-${visit.pid.slice(0, 24)}`,
      // None reaches a phone more than 3 hours after the visit.
      ttlSeconds: Math.max(60, Math.floor((LATE_AFTER_MS - when.ageMs) / 1000)),
    };
  return {
    title:
      visit.kind === 'arrived'
        ? `${who} arrived at ${placeName}`
        : `${who} left ${placeName}`,
    body:
      visit.kind === 'arrived'
        ? 'Tap to see them on the map.'
        : 'Tap to see where they are.',
    path: `/person/${ownerUid}`,
    // A newer visit to the same place replaces an older one still showing.
    collapseKey: `visit-${ownerUid.slice(0, 24)}-${visit.pid.slice(0, 24)}`,
    // An alert that couldn't reach the phone within 30 minutes is no longer news.
    ttlSeconds: ON_TIME_TTL_S,
  };
}
