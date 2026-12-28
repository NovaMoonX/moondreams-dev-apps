// Look now (#1784, owner's picks Dec 23, 4:16 PM ET, and 9:58 PM ET): someone in a circle with a person, at any level,
// who doesn't already see them Live, asks to see them Live for a few minutes. By default the person gets a notification and says yes or no. Each person picks, for
// each other person, Ask me (the default), Always allow (they see you Live without asking each time, and you're still
// notified each time) or Never (they can't ask, and their screen says asking is turned off for them). A yes is only for the person who
// asked, never the whole circle: the rules read it from `waybi/looks/{owner}/{viewer}`, which only this server writes.
// Pure, with a store, so scripts/checks/waybiLook.ts runs it on a fixed clock.
//
// Owner, Dec 23, 9:58 PM ET: the gap before the same person asks again is 5 min; anyone in a circle can be asked,
// whatever level they share at (a break still ends it); Never is shown to the asker as turned off rather than as a no.

import type { AskDelivery } from './blocks.js';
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

/**
 * The facts as someone the owner blocked may know them (#1940): as Hidden, with no break and no one-to-one share, so
 * the answer to an ask is the one a Hidden person's would get, never "you already see them Live".
 */
export const factsWhenBlocked = (facts: LookFacts): LookFacts => ({
  ...facts,
  shared: facts.shared.map((record) => ({
    ...record,
    level: 'nothing',
    breakUntil: null,
    goLiveUntil: null,
  })),
  directUntil: null,
});

export type LookStore = {
  /** How a message from `from` to `to` goes out, by who blocked whom (`askDelivery`, blocks.ts). */
  delivery(from: string, to: string): Promise<AskDelivery>;
  facts(owner: string, viewer: string): Promise<LookFacts>;
  setting(owner: string, viewer: string): Promise<LookSetting>;
  /** Takes back Always allow for the viewer, so they are on Ask me; a Never stays. */
  clearAlways(owner: string, viewer: string): Promise<void>;
  /** How many asks reached `owner` since `sinceMs`. One by someone `owner` blocked counts only for that `viewer`. */
  asksSince(owner: string, sinceMs: number, viewer: string): Promise<number>;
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
  /** Only ever for the person who made the block. */
  | 'blocked'
  | 'turnedOff'
  | 'alreadyLive'
  | 'tooSoon'
  | 'tooManyAsks'
  | 'noAsk'
  | 'expired'
  | 'notLooking'
  | 'badAnswer';

/** `rehearse`: the person asked blocked the asker, so everything runs but no phone is reached (blocks.ts). */
export type AskResult =
  | { ok: true; record: LookRecord; rehearse: boolean }
  | { ok: false; reason: Refusal };

export async function askLook(
  store: LookStore,
  viewer: string,
  owner: string,
  nowMs: number,
): Promise<AskResult> {
  if (viewer === owner) return { ok: false, reason: 'self' };
  const delivery = await store.delivery(viewer, owner);
  const rehearse = delivery === 'rehearse';
  const facts = await store.facts(owner, viewer);
  const can = lookEligibility(rehearse ? factsWhenBlocked(facts) : facts, nowMs);
  if (can !== 'yes') return { ok: false, reason: can };
  if (delivery === 'refuse') return { ok: false, reason: 'blocked' };
  const setting = await store.setting(owner, viewer);
  // Never: nothing is written and nobody is notified; the asker's screen already shows asking as turned off.
  if (setting === 'never') return { ok: false, reason: 'turnedOff' };
  // An Always allow from before the block never lets them in: the ask is one nobody answers.
  const state = rehearse ? 'ask' : outcomeFor(setting);
  if (
    state === 'ask' &&
    (await store.asksSince(owner, nowMs - 60 * 60 * 1000, viewer)) >=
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
  return { ok: true, record, rehearse };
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

/**
 * When `blocker` blocks `person`: a running Look between them ends now, either way, as Stop ends it, so the person
 * looking sees what any ended Look shows. `person` goes from Always allow to Ask me, which `blocker` can also pick any
 * time. What `person` picked for `blocker` stays, since a change on their own phone would give the block away. An open
 * ask stays too, and is never answered. Returns how many Looks ended.
 */
export async function endLooksOnBlock(
  store: LookStore,
  blocker: string,
  person: string,
  nowMs: number,
): Promise<number> {
  await store.clearAlways(blocker, person);
  const ended = await Promise.all(
    [
      [blocker, person],
      [person, blocker],
    ].map(([owner, viewer]) =>
      store.claimChange(
        owner,
        viewer,
        (now) => isLooking(now, nowMs),
        (now) => ({ ...now, untilMs: nowMs }),
      ),
    ),
  );
  return ended.filter((record) => record !== null).length;
}

/**
 * When `owner` picks Hidden for a circle while Looks at them are running: every running Look by someone in that circle
 * ends now, as Stop ends it, so the wait before asking again starts. Someone who taps Hidden expects to be gone now
 * (#1795). A yes given while already Hidden, or Always allow on a new ask after the wait, can start a new one.
 * Returns how many Looks ended.
 */
export async function endLooksOnHidden(
  store: LookStore,
  owner: string,
  circleMembers: string[],
  nowMs: number,
): Promise<number> {
  const ended = await Promise.all(
    circleMembers
      .filter((viewer) => viewer !== owner)
      .map((viewer) =>
        store.claimChange(
          owner,
          viewer,
          (now) => isLooking(now, nowMs),
          (now) => ({ ...now, untilMs: nowMs }),
        ),
      ),
  );
  return ended.filter((record) => record !== null).length;
}

export type LookAnswer = 'yes' | 'no' | 'stop';
export const LOOK_ANSWERS: readonly LookAnswer[] = ['yes', 'no', 'stop'];

export type AnswerResult =
  | { ok: true; record: LookRecord; rehearse: boolean }
  | { ok: false; reason: Refusal };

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
      ? { ok: true, record: after, rehearse: false }
      : { ok: false, reason: 'notLooking' };
  }
  const delivery = await store.delivery(owner, viewer);
  if (delivery === 'refuse') return { ok: false, reason: 'blocked' };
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
  return after
    ? { ok: true, record: after, rehearse: delivery === 'rehearse' }
    : { ok: false, reason: 'noAsk' };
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
