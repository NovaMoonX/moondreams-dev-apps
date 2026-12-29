// Who looked (#1771, owner's answers Dec 23, 11:32 AM and 12:05 PM ET): a person sees how many times each viewer looked
// at their spot today, and can choose to be notified when someone does. The viewer's phone says "I looked"
// (native/waybi/src/looked/lookedModel.ts decides what a look is); this decides whether it counts and whether it
// notifies. The phone's word is never enough: the server checks the viewer can see the person now. Pure, with a store,
// so native/waybi/scripts/checkLooked.mjs and scripts/checks/waybiLookCount.ts run it on a fixed clock.
//
// Blocks (blocks.ts): once either person blocks the other, nothing more is counted or sent, both ways. The viewer's
// phone is always answered the same, so an answer never tells of a block, a break or a level. What was counted earlier
// today stays on the list of the person who was blocked: were the blocker's row to vanish from it, that would tell.
//
// Not Look now (look.ts): that is asking to see someone Live. A look here is seeing a spot already shared with you.

import { hasBlocked } from './blocks.js';
import { dayKey, zoneOrDefault } from './historyDays.js';
import { readAccessGrant, readMemberRecord, type Grant } from './sharingGrants.js';
import type { WaybiPush } from './waybiPush.js';

/** Each viewer counts at most once per 5 min, so watching the map for an hour isn't dozens of looks. */
export const COUNT_GAP_MS = 5 * 60 * 1000;
/** At most one notification per viewer in 5 min. */
export const NOTIFY_GAP_MS = 5 * 60 * 1000;

/**
 * - `seen`: their pin was in clear view on a map zoomed in close.
 * - `opened`: the viewer tapped them, or came back to their open page and stayed. Only this can notify.
 */
export type LookKind = 'seen' | 'opened';

/**
 * One viewer's looks at one person. Only today's is kept: a new day's look replaces it, and `clearOldLooks`
 * deletes it within about an hour of midnight in any case.
 */
export type LookCount = {
  /** The day the count is for, in the time zone of the person looked at (historyDays.ts `dayKey`). */
  day: string;
  count: number;
  countedAt: number;
  notifiedAt?: number;
};

const isTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

export function readLookCount(value: unknown): LookCount | null {
  if (typeof value !== 'object' || value === null) return null;
  const r = value as Record<string, unknown>;
  if (typeof r.day !== 'string' || !isTime(r.count) || !isTime(r.countedAt))
    return null;
  return {
    day: r.day,
    count: r.count,
    countedAt: r.countedAt,
    ...(isTime(r.notifiedAt) ? { notifiedAt: r.notifiedAt } : {}),
  };
}

export type LookFacts = {
  /** The viewer can see this person's spot now: a grant at a level with a spot, no break, no deletion waiting. */
  canSee: boolean;
  /** Either one blocked the other. */
  blocked: boolean;
  /** The person asked to be notified. Off unless they turned it on. */
  wantsToKnow: boolean;
};

export type LookOutcome = {
  /** What to store, or null to leave the record as it is. */
  next: LookCount | null;
  notify: boolean;
};

/** What one "I looked" does. The viewer is always answered the same, so nothing here tells them what was decided. */
export function noteLook(
  before: LookCount | null,
  kind: LookKind,
  facts: LookFacts,
  day: string,
  nowMs: number,
): LookOutcome {
  if (!facts.canSee || facts.blocked) return { next: null, notify: false };
  // A look is counted against the last one even across midnight, so 11:58 PM and 12:01 AM are one look.
  const counts =
    before === null || Math.abs(nowMs - before.countedAt) >= COUNT_GAP_MS;
  const notify =
    kind === 'opened' &&
    facts.wantsToKnow &&
    (before?.notifiedAt === undefined ||
      Math.abs(nowMs - before.notifiedAt) >= NOTIFY_GAP_MS);
  if (!counts && !notify) return { next: null, notify: false };
  const sameDay = before !== null && before.day === day;
  const had = sameDay ? before.count : 0;
  const notifiedAt = notify ? nowMs : before?.notifiedAt;
  return {
    next: {
      day: counts ? day : (before?.day ?? day),
      count: counts ? had + 1 : (before?.count ?? 0),
      countedAt: counts ? nowMs : (before?.countedAt ?? nowMs),
      ...(notifiedAt === undefined ? {} : { notifiedAt }),
    },
    notify,
  };
}

/** A count from a day that is over, which the hourly deletion removes. */
export const isOver = (record: LookCount, today: string) => record.day < today;

/** Reads by path under the database root; `change` is a transaction whose update returns undefined to leave it. */
export type LookCountStore = {
  read(path: string): Promise<unknown>;
  change(
    path: string,
    update: (now: unknown) => LookCount | undefined,
  ): Promise<boolean>;
  /** Deletes these viewers' records, each only while `isStillOver` holds. Returns how many are gone. */
  removeOver(
    person: string,
    viewers: string[],
    isStillOver: (now: unknown) => boolean,
  ): Promise<number>;
};

export const whoLookedPath = (person: string, viewer: string) =>
  `waybi/whoLooked/${person}/${viewer}`;

/**
 * Whether `viewer` can see `person`'s spot now: the same question the rule on `waybi/live` and `waybi/stream` asks,
 * from the records as they are, so a grant the sync hasn't taken away yet doesn't count. Blocks are asked apart.
 */
export async function canSeeSpot(
  store: Pick<LookCountStore, 'read'>,
  person: string,
  viewer: string,
  nowMs: number,
): Promise<boolean> {
  const [deleting, until, access] = await Promise.all([
    store.read(`waybi/deletions/${person}`),
    store.read(`waybi/direct/${person}/${viewer}/until`),
    store.read(`waybi/access/${person}/${viewer}`),
  ]);
  if ((deleting ?? null) !== null) return false;
  if (typeof until === 'number' && until > nowMs) return true;
  const grant = readAccessGrant(access);
  const through = async (part: Grant | undefined, isGoLive: boolean) => {
    if (!part) return false;
    const [theirs, mine] = await Promise.all([
      store.read(`waybi/circles/${part.via}/members/${person}`),
      store.read(`waybi/circles/${part.via}/members/${viewer}`),
    ]);
    const record = readMemberRecord(theirs);
    if (record === null || (mine ?? null) === null) return false;
    if (record.breakUntil !== null && record.breakUntil > nowMs) return false;
    return isGoLive
      ? record.level !== 'nothing' &&
          record.goLiveUntil !== null &&
          record.goLiveUntil > nowMs
      : record.level === 'live' || record.level === 'stream';
  };
  const ways = await Promise.all([
    through(grant?.spot, false),
    through(grant?.stream, false),
    through(grant?.goLive, true),
  ]);
  return ways.some(Boolean);
}

/** The most people one call may name: more pins than a map ever shows at neighborhood zoom. */
export const MAX_PEOPLE_AT_ONCE = 50;

/**
 * Counts one viewer's look at one person, and says whether to notify them. The day is the person's own, from the time
 * zone their phone keeps for day history.
 */
export async function recordLook(
  store: LookCountStore,
  viewer: string,
  person: string,
  kind: LookKind,
  nowMs: number,
): Promise<{ counted: boolean; notify: boolean }> {
  const nothing = { counted: false, notify: false };
  if (viewer === person) return nothing;
  const [canSee, byPerson, byViewer, wants, zone] = await Promise.all([
    canSeeSpot(store, person, viewer, nowMs),
    hasBlocked(store, person, viewer),
    hasBlocked(store, viewer, person),
    store.read(`waybi/settings/${person}/lookAlerts`),
    store.read(`waybi/history/${person}/zone`),
  ]);
  const facts: LookFacts = {
    canSee,
    blocked: byPerson || byViewer,
    wantsToKnow: wants === true,
  };
  if (!facts.canSee || facts.blocked) return nothing;
  const day = dayKey(nowMs, zoneOrDefault(zone));
  // Decided inside the transaction, so two calls at once count one look and send one notification.
  let outcome: LookOutcome = { next: null, notify: false };
  const wrote = await store.change(whoLookedPath(person, viewer), (now) => {
    outcome = noteLook(readLookCount(now), kind, facts, day, nowMs);
    return outcome.next ?? undefined;
  });
  return wrote && outcome.next !== null
    ? { counted: outcome.next.countedAt === nowMs, notify: outcome.notify }
    : nothing;
}

/** The notification (owner, Dec 29): quiet, off unless they turned it on, and a tap opens the **Sharing** tab. */
export const lookPush = (name: string, viewer: string): WaybiPush => ({
  title: `${name || 'Someone'} is looking at your spot`,
  body: 'Tap to see who looked today.',
  path: '/sharing',
  collapseKey: `look.${viewer}`.slice(0, 64),
  // About a moment: a phone that was off for longer hears nothing late.
  ttlSeconds: 10 * 60,
  quiet: true,
});

/** The records of one person whose day is over, for the hourly deletion. A record that isn't one goes too. */
export function overLooks(
  records: Record<string, unknown> | null,
  zone: unknown,
  nowMs: number,
): string[] {
  const today = dayKey(nowMs, zoneOrDefault(zone));
  return Object.entries(records ?? {}).flatMap(([viewer, value]) => {
    const record = readLookCount(value);
    return record === null || isOver(record, today) ? [viewer] : [];
  });
}

const PEOPLE_AT_ONCE = 20;

/**
 * Deletes what is over for each person, a few people at a time: two small reads each. A failure is told and left for
 * the next hour, and never stops the others.
 */
export async function clearOver(
  store: Pick<LookCountStore, 'read' | 'removeOver'>,
  people: string[],
  nowMs: number,
  onError: (error: unknown) => void,
): Promise<{ removed: number; failed: number }> {
  let removed = 0;
  let failed = 0;
  const clearOne = async (person: string) => {
    try {
      const [records, zone] = await Promise.all([
        store.read(`waybi/whoLooked/${person}`),
        store.read(`waybi/history/${person}/zone`),
      ]);
      const over = overLooks(
        records as Record<string, unknown> | null,
        zone,
        nowMs,
      );
      if (over.length > 0) {
        // Added after the wait: people are cleared side by side.
        const gone = await store.removeOver(
          person,
          over,
          (now) => overLooks({ now }, zone, nowMs).length > 0,
        );
        removed += gone;
      }
    } catch (error) {
      failed += 1;
      onError(error);
    }
  };
  for (let i = 0; i < people.length; i += PEOPLE_AT_ONCE)
    await Promise.all(people.slice(i, i + PEOPLE_AT_ONCE).map(clearOne));
  return { removed, failed };
}
