// Look now (#1784, owner's picks Dec 23, 4:16 PM ET, and 9:58 PM ET): someone in a circle with a person, at any level,
// who doesn't already see them Live, asks to see them Live for a few minutes. By default the person gets a notification and says yes or no. Each person picks, for
// each other person, Ask me (the default), Always allow (they see you Live without asking each time, and you're still
// notified each time) or Never (they can't ask, and their screen says asking is turned off for them). A yes is only for the person who
// asked, never the whole circle: the rules read it from `waybi/looks/{owner}/{viewer}`, which only this server writes.
// Pure, with a store, so scripts/checks/waybiLook.ts runs it on a fixed clock.
//
// Owner, Dec 23, 9:58 PM ET: the gap before the same person asks again is 5 min; anyone in a circle can be asked,
// whatever level they share at (a break still ends it); Never is shown to the asker as turned off rather than as a no.

import type { WaybiPush } from './waybiPush.js';
import type { MemberRecord } from './sharingGrants.js';

/** How long a Look lasts once allowed: the phone sends Live for this long, and the rules let only the asker read it. */
export const LOOK_MS = 5 * 60 * 1000;
/** After a Look ends, or an ask is turned down or left unanswered, the same person waits this long to ask again. */
export const LOOK_GAP_MS = 5 * 60 * 1000;
/** An ask can be said yes to for this long; after that it's about a moment that has passed. */
export const ANSWER_WITHIN_MS = 5 * 60 * 1000;
/** At most this many asks reach one person in an hour, from everyone together, so a big circle can't flood them. */
export const MAX_LOOK_ASKS_PER_HOUR = 5;

/** The owner's choice for one viewer, at `waybi/lookSettings/{owner}/{viewer}`; nothing stored means Ask me. */
export type LookSetting = 'ask' | 'always' | 'never';
export const LOOK_SETTINGS: readonly LookSetting[] = ['ask', 'always', 'never'];

/** `waybi/looks/{owner}/{viewer}`, mirrored at `waybi/lookOut/{viewer}/{owner}` for the viewer's one listener. */
export type LookState = 'ask' | 'allowed' | 'declined';
export type LookRecord = {
  askedAt: number;
  state: LookState;
  /** When an allowed Look ends; the rules stop the asker's reads then. */
  untilMs?: number;
  answeredAt?: number;
};

export const readLookSetting = (value: unknown): LookSetting =>
  value === 'always' || value === 'never' ? value : 'ask';

export function readLookRecord(value: unknown): LookRecord | null {
  if (typeof value !== 'object' || value === null) return null;
  const r = value as Record<string, unknown>;
  if (typeof r.askedAt !== 'number') return null;
  if (r.state !== 'ask' && r.state !== 'allowed' && r.state !== 'declined')
    return null;
  return {
    askedAt: r.askedAt,
    state: r.state,
    ...(typeof r.untilMs === 'number' ? { untilMs: r.untilMs } : {}),
    ...(typeof r.answeredAt === 'number' ? { answeredAt: r.answeredAt } : {}),
  };
}

/** What a new ask turns into, from the owner's choice for that viewer. */
export const outcomeFor = (setting: LookSetting): LookState =>
  setting === 'always' ? 'allowed' : setting === 'never' ? 'declined' : 'ask';

/**
 * When this viewer may ask again, or null when they may ask now: a running Look or an open ask blocks a new one, and
 * after a Look ends, or a no or an unanswered ask, they wait LOOK_GAP_MS.
 */
export function nextAskAtMs(
  record: LookRecord | null,
  nowMs: number,
): number | null {
  if (record === null) return null;
  // The wait runs from when the Look, the no, or the time to answer ended (owner, Dec 23: 5 min).
  const at =
    record.state === 'allowed'
      ? (record.untilMs ?? record.askedAt) + LOOK_GAP_MS
      : record.state === 'declined'
        ? (record.answeredAt ?? record.askedAt) + LOOK_GAP_MS
        : record.askedAt + ANSWER_WITHIN_MS + LOOK_GAP_MS;
  return at > nowMs ? at : null;
}

/** Whether an ask can still be said yes to. */
export const isOpenAsk = (record: LookRecord | null, nowMs: number) =>
  record !== null &&
  record.state === 'ask' &&
  nowMs - record.askedAt <= ANSWER_WITHIN_MS;

/** Whether a Look is running now: allowed and not yet over. */
export const isLooking = (record: LookRecord | null, nowMs: number) =>
  record !== null &&
  record.state === 'allowed' &&
  (record.untilMs ?? 0) > nowMs;

/** The facts the server reads to decide whether someone may ask. */
export type LookFacts = {
  /** The owner's record in each circle both people are in. */
  shared: MemberRecord[];
  /** When the owner's one-to-one share to the viewer ends, or null. */
  directUntil: number | null;
  /** The owner asked for their account to be deleted, so nobody sees them. */
  deletionPending: boolean;
};

/**
 * - `yes`: the two share a circle where the owner isn't on a break, at any level, and the viewer doesn't see them Live.
 * - `alreadyLive`: they already see the owner Live (a circle on Live, a Go Live or a one-to-one share).
 * - `notShared`: no circle together where the owner isn't on a break (or their account is being deleted).
 */
export type Eligibility = 'yes' | 'alreadyLive' | 'notShared';

export function lookEligibility(
  { shared, directUntil, deletionPending }: LookFacts,
  nowMs: number,
): Eligibility {
  if (deletionPending) return 'notShared';
  const open = shared.filter(
    (m) => !(m.breakUntil !== null && m.breakUntil > nowMs),
  );
  const live =
    (directUntil !== null && directUntil > nowMs) ||
    open.some(
      (m) =>
        m.level === 'stream' ||
        (m.level !== 'nothing' &&
          m.goLiveUntil !== null &&
          m.goLiveUntil > nowMs),
    );
  if (live) return 'alreadyLive';
  return open.length > 0 ? 'yes' : 'notShared';
}

export type LookStore = {
  facts(owner: string, viewer: string): Promise<LookFacts>;
  setting(owner: string, viewer: string): Promise<LookSetting>;
  /** How many asks reached `owner` since `sinceMs`, from anyone. */
  asksSince(owner: string, sinceMs: number): Promise<number>;
  read(owner: string, viewer: string): Promise<LookRecord | null>;
  /** Writes `next` only if the viewer may ask now (`nextAskAtMs` null on the stored record); false when not. */
  claimAsk(
    owner: string,
    viewer: string,
    next: LookRecord,
    nowMs: number,
  ): Promise<boolean>;
  /** Replaces the record only if `ok` holds for the stored one; false when it didn't. */
  claimChange(
    owner: string,
    viewer: string,
    ok: (now: LookRecord | null) => boolean,
    next: (now: LookRecord) => LookRecord,
  ): Promise<LookRecord | null>;
  /** Every pair with `uid` on either side: the Looks at them and the Looks they asked for. */
  pairsWith(uid: string): Promise<{ owner: string; viewer: string }[]>;
  /** Removes the record and its copy only if `ok` holds for the stored one; false when it didn't. */
  clear(
    owner: string,
    viewer: string,
    ok: (now: LookRecord | null) => boolean,
  ): Promise<boolean>;
};

export type Refusal =
  | 'self'
  | 'notShared'
  | 'turnedOff'
  | 'alreadyLive'
  | 'tooSoon'
  | 'tooManyAsks'
  | 'noAsk'
  | 'expired'
  | 'notLooking'
  | 'badAnswer';

export type AskResult =
  { ok: true; record: LookRecord } | { ok: false; reason: Refusal };

export async function askLook(
  store: LookStore,
  viewer: string,
  owner: string,
  nowMs: number,
): Promise<AskResult> {
  if (viewer === owner) return { ok: false, reason: 'self' };
  const can = lookEligibility(await store.facts(owner, viewer), nowMs);
  if (can !== 'yes') return { ok: false, reason: can };
  const setting = await store.setting(owner, viewer);
  // Never: nothing is written and nobody is notified; the asker's screen already shows asking as turned off.
  if (setting === 'never') return { ok: false, reason: 'turnedOff' };
  const state = outcomeFor(setting);
  if (
    state === 'ask' &&
    (await store.asksSince(owner, nowMs - 60 * 60 * 1000)) >=
      MAX_LOOK_ASKS_PER_HOUR
  )
    return { ok: false, reason: 'tooManyAsks' };
  const record: LookRecord =
    state === 'allowed'
      ? { askedAt: nowMs, state, untilMs: nowMs + LOOK_MS, answeredAt: nowMs }
      : state === 'declined'
        ? { askedAt: nowMs, state, answeredAt: nowMs }
        : { askedAt: nowMs, state };
  if (!(await store.claimAsk(owner, viewer, record, nowMs)))
    return { ok: false, reason: 'tooSoon' };
  return { ok: true, record };
}

/**
 * After `uid`'s place in a circle changes (a break, a new level, leaving or being removed): every running Look and
 * open ask with them on either side ends at once when the two no longer share a circle where the owner isn't on a break. The record
 * is removed, so the rules stop the viewer's reads and the owner's phone stops sending Live. A Look that the change
 * leaves standing (they still share another circle, or the viewer now sees them Live) runs on. Returns
 * how many ended.
 */
export async function endLooksNoLongerShared(
  store: LookStore,
  uid: string,
  nowMs: number,
): Promise<number> {
  const live = (r: LookRecord | null) =>
    isLooking(r, nowMs) || isOpenAsk(r, nowMs);
  const ended = await Promise.all(
    (await store.pairsWith(uid)).map(async ({ owner, viewer }) => {
      if (!live(await store.read(owner, viewer))) return false;
      const can = lookEligibility(await store.facts(owner, viewer), nowMs);
      return can === 'notShared' && store.clear(owner, viewer, live);
    }),
  );
  return ended.filter(Boolean).length;
}

export type LookAnswer = 'yes' | 'no' | 'stop';
export const LOOK_ANSWERS: readonly LookAnswer[] = ['yes', 'no', 'stop'];

export type AnswerResult =
  { ok: true; record: LookRecord } | { ok: false; reason: Refusal };

/** The owner's answer to an open ask (yes or no), or Stop on a running Look, which ends it now. */
export async function answerLook(
  store: LookStore,
  owner: string,
  viewer: string,
  raw: unknown,
  nowMs: number,
): Promise<AnswerResult> {
  if (!LOOK_ANSWERS.includes(raw as LookAnswer))
    return { ok: false, reason: 'badAnswer' };
  const choice = raw as LookAnswer;
  const before = await store.read(owner, viewer);
  if (choice === 'stop') {
    if (!isLooking(before, nowMs)) return { ok: false, reason: 'notLooking' };
    const after = await store.claimChange(
      owner,
      viewer,
      (now) => isLooking(now, nowMs),
      (now) => ({ ...now, untilMs: nowMs }),
    );
    return after
      ? { ok: true, record: after }
      : { ok: false, reason: 'notLooking' };
  }
  if (before === null || before.state !== 'ask')
    return { ok: false, reason: 'noAsk' };
  if (!isOpenAsk(before, nowMs)) return { ok: false, reason: 'expired' };
  // Leaving a circle, or a break, since the ask ends the right to look through this yes.
  if (
    choice === 'yes' &&
    lookEligibility(await store.facts(owner, viewer), nowMs) !== 'yes'
  )
    return { ok: false, reason: 'notShared' };
  const after = await store.claimChange(
    owner,
    viewer,
    (now) => isOpenAsk(now, nowMs),
    (now) =>
      choice === 'yes'
        ? {
            ...now,
            state: 'allowed',
            untilMs: nowMs + LOOK_MS,
            answeredAt: nowMs,
          }
        : { ...now, state: 'declined', answeredAt: nowMs },
  );
  return after ? { ok: true, record: after } : { ok: false, reason: 'noAsk' };
}

export const firstName = (name: string) =>
  name.trim().split(/\s+/)[0] || 'Someone';
const minutes = Math.round(LOOK_MS / 60000);

/** To the owner, for Ask me: a yes or no. */
export function askLookPush(viewerName: string, viewerUid: string): WaybiPush {
  const who = firstName(viewerName);
  return {
    title: `${who} wants to see where you are right now`,
    body: `Tap to answer. If you say yes, only ${who} sees you Live, for ${minutes} min.`,
    path: `/look/from/${viewerUid}`,
    collapseKey: `look-${viewerUid.slice(0, 40)}`,
    ttlSeconds: Math.round(ANSWER_WITHIN_MS / 1000),
  };
}

/**
 * To the owner, for Always allow: they're always told someone is looking (#1771). The data wakes their phone into
 * Live until the Look ends (src/look/lookWake.ts), even with Waybi closed.
 */
export function lookingPush(
  viewerName: string,
  viewerUid: string,
  ownerUid: string,
  untilMs: number,
): WaybiPush {
  const who = firstName(viewerName);
  return {
    title: `${who} is looking at where you are`,
    body: `You let ${who} look anytime. Only ${who} sees you Live, for ${minutes} min.`,
    path: `/look/from/${viewerUid}`,
    collapseKey: `look-${viewerUid.slice(0, 40)}`,
    ttlSeconds: Math.round(LOOK_MS / 1000),
    data: lookWake(ownerUid, untilMs),
  };
}

/** The data part that turns Live on for one Look on the owner's phone. */
export const lookWake = (ownerUid: string, untilMs: number) => ({
  wake: 'look',
  owner: ownerUid,
  untilMs: String(untilMs),
});

/** To the viewer, once the owner says yes. A no tells them nothing by notification; their screen says it. */
export function yesPush(ownerName: string, ownerUid: string): WaybiPush {
  const who = firstName(ownerName);
  return {
    title: `${who} said yes`,
    body: `You can see ${who} Live for ${minutes} min.`,
    path: `/look/${ownerUid}`,
    collapseKey: `look-yes-${ownerUid.slice(0, 32)}`,
    ttlSeconds: Math.round(LOOK_MS / 1000),
  };
}

/**
 * How long an ended Look, a no or an unanswered ask is kept before the daily job removes it. Nothing reads one long
 * after it ends: the wait before asking again is 10 min at most, and the hourly count of asks reaches back one hour.
 * A day leaves room for clocks and a missed run, and keeps far less than 30 days.
 */
export const LOOK_KEEP_AFTER_END_MS = 24 * 60 * 60 * 1000;

/** When a record stopped mattering: a Look's end, a no, or the end of the time to answer an ask. */
export const lookEndedAtMs = (record: LookRecord) =>
  record.state === 'allowed'
    ? (record.untilMs ?? record.askedAt)
    : record.state === 'declined'
      ? (record.answeredAt ?? record.askedAt)
      : record.askedAt + ANSWER_WITHIN_MS;

/** Whether the daily job removes this record now: it ended a day ago or more, or it isn't a record at all. */
export const isLookDue = (record: LookRecord | null, nowMs: number) =>
  record === null || lookEndedAtMs(record) + LOOK_KEEP_AFTER_END_MS <= nowMs;

/** One stored Look, at `waybi/looks/{owner}/{viewer}` or its copy at `waybi/lookOut/{viewer}/{owner}`. */
export type StoredLook = { path: string; record: LookRecord | null };

export type LookRetentionStore = {
  /** Every record under `waybi/looks` and `waybi/lookOut`, copies included, so a copy left alone is found too. */
  all(): Promise<StoredLook[]>;
  /** Removes the record at `path` only if `ok` holds for what is stored there now; false when it didn't. */
  removeIf(
    path: string,
    ok: (now: LookRecord | null) => boolean,
  ): Promise<boolean>;
};

/**
 * Removes every Look, no and ask that ended a day ago or more, both copies, once a day (pruneWaybiPoints). Each one
 * is checked again as it is removed, so a new ask written since the read is never lost. Returns how many went.
 */
export async function pruneEndedLooks(
  store: LookRetentionStore,
  nowMs: number,
): Promise<number> {
  const due = (r: LookRecord | null) => isLookDue(r, nowMs);
  const removed = await Promise.all(
    (await store.all())
      .filter(({ record }) => due(record))
      .map(({ path }) => store.removeIf(path, due)),
  );
  return removed.filter(Boolean).length;
}

export type LookChoiceStore = {
  /** Whom `uid` made a Looking choice for (`waybi/lookSettings/{uid}`). */
  choicesOf(uid: string): Promise<string[]>;
  /** Everyone in the circle now. */
  membersOf(cid: string): Promise<string[]>;
  /** Whether the two are both in any circle, at any level, a break included. */
  shareACircle(a: string, b: string): Promise<boolean>;
  /** Removes both people's choices for each other. */
  removeChoices(a: string, b: string): Promise<void>;
};

/**
 * After `uid` leaves `cid` or is taken out of it: each person they no longer share any circle with loses the Always
 * allow or Never they set for `uid`, and `uid` loses theirs, both ways. Coming back together means being asked again
 * (Ask me). A break isn't leaving, so it keeps the choice. Returns how many pairs were cleared.
 */
export async function forgetChoicesNoLongerShared(
  store: LookChoiceStore,
  uid: string,
  cid: string,
): Promise<number> {
  // The circle's others are found from the circle; a circle that is gone leaves only `uid`'s own choices to go by,
  // and each other member's own leaving runs this for them too.
  const [mine, members] = await Promise.all([
    store.choicesOf(uid),
    store.membersOf(cid),
  ]);
  const others = [...new Set([...mine, ...members])].filter((o) => o !== uid);
  const cleared = await Promise.all(
    others.map(async (other) => {
      if (await store.shareACircle(uid, other)) return false;
      await store.removeChoices(uid, other);
      return true;
    }),
  );
  return cleared.filter(Boolean).length;
}
