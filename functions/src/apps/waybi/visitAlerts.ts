// Turns one recorded visit (an arrival at or departure from a place, `waybi/visits/{uid}/{visitId}`, written once by the
// person's phone, #1707) into push messages for the people who asked to hear about it (#1606). Pure, with a store, so
// scripts/checks/waybiVisitAlerts.ts runs it on a fixed clock.
//
// Who hears is checked now, at send time, never from the visit's own `cids` hint: for each circle the person is in,
// the place must still be one of the circle's places, the person must still share at least Arrive & leave there with
// no break running, and they must not have turned off "People can hear when I'm here" for that place in that circle.
// On Live and On the map the person must also have said yes to being asked about arrivals (arrivalsShared.ts).
// Then only circle members who turned on alerts for this person and place hear, for the kind they chose.
// Who hears: only people who opted in per person and place (`wantsAlert`).
// How late is too late (owner, Dec 22; Dec 25: saying someone arrived when it was 10 minutes ago is misleading), by
// `visitAgeMs`, banded by `lateness`:
// - under 5 minutes (`LATE_AFTER_MS`): the alert as it is, "Kai arrived at Home", and it expires once it would reach
//   the phone 5 minutes after the visit, so it never arrives later without its time;
// - 5 minutes to 3 hours (`TOO_LATE_AFTER_MS`, both ends included): always with the real time, "Kai arrived at Home
//   at 2:10 PM", in the viewer's own zone (`waybi/history/{viewer}/zone`), else the person's, else "earlier";
// - over 3 hours, or a later visit to the same place already recorded (they left, or came back): no alert.
// The visit itself is always kept, so it still shows in their day.

import { sharesArrivals } from './arrivalsShared.js';
import type { WaybiPush } from './waybiPush.js';

export const LATE_AFTER_MS = 5 * 60 * 1000;
export const TOO_LATE_AFTER_MS = 3 * 60 * 60 * 1000;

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
  /** The person's own answer to being asked about arrivals (`waybi/settings/{uid}/arrivals`), or null. */
  arrivalsAnswer(uid: string): Promise<unknown>;
  /** Everyone in the circle now. */
  memberIds(cid: string): Promise<string[]>;
  /**
   * When the person last stopped being quiet in this circle (`waybi/visitQuiet/{uid}/{cid}`, written by the
   * member trigger with `quietEndedAt`): Hidden turned off, or a break ended early or taken off. Null if never.
   */
  quietUntil(uid: string, cid: string): Promise<unknown>;
  /**
   * When the person last turned "People can hear when I'm here" back on for this place in this circle
   * (`waybi/placeQuietEnded/{uid}/{cid}/{pid}`, written by the place switch trigger with `placeQuietEndedAt`). Null if never.
   */
  placeQuietUntil(uid: string, cid: string, pid: string): Promise<unknown>;
  /** The circle's place (`name`), or null. */
  circlePlace(cid: string, pid: string): Promise<{ name?: unknown } | null>;
  /** True when the person turned off "People can hear when I'm here" for this place in this circle. */
  isQuiet(uid: string, cid: string, pid: string): Promise<boolean>;
  /** What `viewer` asked to hear about `owner` at `pid` (`waybi/alertsFor/{viewer}/{owner}/{pid}`). */
  alertChoice(viewer: string, owner: string, pid: string): Promise<AlertChoice>;
  /** Who of `viewers` has no block with `owner`, either way (`mayHearAbout`, blocks.ts). */
  unblocked(owner: string, viewers: string[]): Promise<string[]>;
  /** The person's visits recorded after `visitId` (ids are `{atMs}-{a|l}-{pid}`, so key order is time order). */
  visitsAfter(uid: string, visitId: string): Promise<unknown[]>;
  /** The IANA zone the person's app last wrote (`waybi/history/{uid}/zone`), or null. Read only for a late visit. */
  zoneOf(uid: string): Promise<unknown>;
};

export type Recipient = {
  uid: string;
  placeName: string;
  /** Set only for a late visit: " at 2:10 PM" in the zone picked for this viewer, or " earlier" with none. */
  at?: string;
};

export type VisitAlertPlan =
  | {
      send: false;
      reason: 'tooLate' | 'superseded' | 'bad' | 'noCircle' | 'nobodyAsked';
    }
  | { send: true; to: Recipient[] };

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

/** Which band the visit's age falls in (owner, Dec 22). */
export function lateness(ageMs: number): 'onTime' | 'late' | 'tooLate' {
  if (ageMs < LATE_AFTER_MS) return 'onTime';
  return ageMs <= TOO_LATE_AFTER_MS ? 'late' : 'tooLate';
}

/** True when a visit recorded after this one is at the same place: they already left it, or came back to it. */
export function isSuperseded(visit: Visit, later: unknown[]): boolean {
  return later.some((raw) => readVisit(raw)?.pid === visit.pid);
}

const zoneOrNull = (zone: unknown): string | null => {
  if (typeof zone !== 'string' || zone.length === 0 || zone.length > 64)
    return null;
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
    }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
};

/** " at 2:10 PM" in `zone`, or " earlier" when no zone is known (the server can't tell which day it was for them). */
export function atText(whenMs: number, zone: unknown): string {
  const timeZone = zoneOrNull(zone);
  if (!timeZone) return ' earlier';
  const time = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(whenMs));
  return ` at ${time}`;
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
  const [place, member, quiet, quietUntil, placeQuietUntil, answer] = await Promise.all([
    store.circlePlace(cid, visit.pid),
    store.member(cid, uid),
    store.isQuiet(uid, cid, visit.pid),
    store.quietUntil(uid, cid),
    store.placeQuietUntil(uid, cid, visit.pid),
    store.arrivalsAnswer(uid),
  ]);
  if (!place || !member || quiet) return null;
  if (!sharesArrivals(member.level, answer)) return null;
  // Hidden, or a break, may have ended since the visit (picked on another phone, or with this one's list out of date):
  // a visit from before that moment stays quiet. When it happened is the earlier of the phone's time for it and the
  // server's own reckoning, so a phone clock running ahead can't date it after the quiet ended.
  const happenedAt = Math.min(visit.atMs, nowMs - visitAgeMs(visit, nowMs));
  if (typeof quietUntil === 'number' && quietUntil > happenedAt) return null;
  // The same for this place's own switch: a visit from while they had it off stays quiet once it's back on.
  if (typeof placeQuietUntil === 'number' && placeQuietUntil > happenedAt)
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

/** A member record as the alert and the trigger read it. */
type MemberQuiet = { level?: unknown; breakUntil?: unknown } | null;

const quietAt = (member: MemberQuiet, nowMs: number) =>
  member !== null &&
  (member.level === 'nothing' ||
    (typeof member.breakUntil === 'number' && member.breakUntil > nowMs));

/**
 * For the member trigger: `nowMs` when this write ends a quiet stretch (Hidden turned off, or a running break ended
 * early or taken off), else null. A break that runs out by itself writes nothing, and needs nothing: its own
 * `breakUntil` stays on the record and keeps visits made before it quiet.
 */
export function quietEndedAt(
  before: MemberQuiet,
  after: MemberQuiet,
  nowMs: number,
): number | null {
  if (!quietAt(before, nowMs)) return null;
  if (after !== null && quietAt(after, nowMs)) return null;
  return nowMs;
}

/**
 * The saved quiet ends (`waybi/visitQuiet`, as `{uid: {cid: ms}}`) that no alert can use any more: older than
 * TOO_LATE_AFTER_MS, the latest a visit still alerts. The daily visits cleanup removes them, and an alert that reads
 * one removes it too.
 */
export function staleQuietPaths(tree: unknown, nowMs: number): string[] {
  if (!tree || typeof tree !== 'object') return [];
  return Object.entries(tree as Record<string, unknown>).flatMap(([uid, circles]) =>
    circles && typeof circles === 'object'
      ? Object.entries(circles as Record<string, unknown>)
          .filter(([, at]) => typeof at !== 'number' || nowMs - at > TOO_LATE_AFTER_MS)
          .map(([cid]) => `waybi/visitQuiet/${uid}/${cid}`)
      : [`waybi/visitQuiet/${uid}`],
  );
}

/** For the place switch trigger: `nowMs` when "People can hear when I'm here" goes back on for a place, else null. */
export function placeQuietEndedAt(
  before: unknown,
  after: unknown,
  nowMs: number,
): number | null {
  return before === true && after !== true ? nowMs : null;
}

/**
 * The saved place switch ends (`waybi/placeQuietEnded`, as `{uid: {cid: {pid: ms}}}`) that no alert can use any more,
 * past TOO_LATE_AFTER_MS like `staleQuietPaths`.
 */
export function stalePlaceQuietPaths(tree: unknown, nowMs: number): string[] {
  if (!tree || typeof tree !== 'object') return [];
  return Object.entries(tree as Record<string, unknown>).flatMap(([uid, circles]) =>
    circles && typeof circles === 'object'
      ? staleQuietPaths(circles, nowMs).map((path) =>
          path.replace(/^waybi\/visitQuiet\//, `waybi/placeQuietEnded/${uid}/`),
        )
      : [`waybi/placeQuietEnded/${uid}`],
  );
}

export async function planVisitAlert(
  store: VisitAlertStore,
  uid: string,
  visitId: string,
  raw: unknown,
  nowMs: number,
): Promise<VisitAlertPlan> {
  const visit = readVisit(raw);
  if (!visit) return { send: false, reason: 'bad' };
  const ageMs = visitAgeMs(visit, nowMs);
  const band = lateness(ageMs);
  if (band === 'tooLate') return { send: false, reason: 'tooLate' };
  if (
    band === 'late' &&
    isSuperseded(visit, await store.visitsAfter(uid, visitId))
  )
    return { send: false, reason: 'superseded' };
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
  const wanting = asked.filter((v): v is Recipient => v !== null);
  const hear = await store.unblocked(
    uid,
    wanting.map((v) => v.uid),
  );
  const to = wanting.filter((v) => hear.includes(v.uid));
  if (to.length === 0) return { send: false, reason: 'nobodyAsked' };
  if (band === 'onTime') return { send: true, to };
  // Late: say when, by the server's own reckoning of when it happened (free of the phone's clock), in the viewer's
  // zone, since that's the clock they read it by; the person's own zone stands in for a viewer who has none.
  const happenedAt = nowMs - ageMs;
  const ownZone = zoneOrNull(await store.zoneOf(uid));
  const timed = await Promise.all(
    to.map(async (v) => ({
      ...v,
      at: atText(happenedAt, zoneOrNull(await store.zoneOf(v.uid)) ?? ownZone),
    })),
  );
  return { send: true, to: timed };
}

/** People grouped by the words they'll read (the place's name, and the time for a late visit), one push per group. */
export function byWording(
  to: Recipient[],
): Array<{ placeName: string; at?: string; uids: string[] }> {
  const groups = new Map<
    string,
    { placeName: string; at?: string; uids: string[] }
  >();
  to.forEach(({ uid, placeName, at }) => {
    const key = JSON.stringify([placeName, at ?? null]);
    const group = groups.get(key) ?? {
      placeName,
      ...(at === undefined ? {} : { at }),
      uids: [],
    };
    group.uids.push(uid);
    groups.set(key, group);
  });
  return [...groups.values()];
}

/** The words of the push: "Kai arrived at Home" / "Kai left Home", with " at 2:10 PM" (or " earlier") when late. */
export function visitPush(
  personName: string,
  ownerUid: string,
  visit: Visit,
  placeName: string,
  at = '',
  ageMs = 0,
): WaybiPush {
  const who = personName.trim() || 'Someone';
  return {
    title:
      visit.kind === 'arrived'
        ? // On time, the words the store picture shows (scripts/waybi/storePictures/screens.ts); late, with the time.
          `${who} arrived at ${placeName}` + at
        : `${who} left ${placeName}` + at,
    body:
      visit.kind === 'arrived'
        ? 'Tap to see them on the map.'
        : 'Tap to see where they are.',
    path: `/person/${ownerUid}`,
    // A newer visit to the same place replaces an older one still showing.
    collapseKey: `visit-${ownerUid.slice(0, 24)}-${visit.pid.slice(0, 24)}`,
    // One without its time lives only until it would be 5 minutes old, so it never reads as just now when it isn't.
    // One with its time can still arrive within 30 minutes, since it says when.
    ttlSeconds:
      at === ''
        ? Math.max(60, Math.round((LATE_AFTER_MS - ageMs) / 1000))
        : 30 * 60,
  };
}
