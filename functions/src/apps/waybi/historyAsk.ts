// Asking to see someone's day (owner, Dec 25, drawing 4 of the day history plan): where someone's day would be, a
// person who shares a circle with them can tap "Ask Kai". Kai is notified ("Maya asked to see your day") and answers
// Yes or Not now. Yes shares Kai's day with Maya alone, from that day on, even through a circle Kai's day is off for
// (`waybi/historyYes/{owner}/{viewer}`); it is also Kai's first yes to sharing their day if they hadn't given one
// (`waybi/historyStart/{owner}`), so days before it stay private. A Not now, or no answer, tells Maya nothing: her
// button says "Asked" until she can ask again, and the two look the same to her.
//
// Limits (owner, Dec 25): one ask per pair per 7 days, at most 3 asks reaching one person in a day, and nobody the
// owner turned day sharing off for (`waybi/historyOff/{owner}/people/{viewer}`) can ask. Pure, with a store, so
// scripts/checks/waybiHistoryAsk.ts runs it on a fixed clock, as checkIn.ts does for Ask to check in.

import { firstName } from './checkIn.js';
import type { WaybiPush } from './waybiPush.js';

/** One ask per pair this long: a day is a bigger ask than a check-in or a 5-minute Look. */
export const HISTORY_ASK_GAP_MS = 7 * 24 * 60 * 60 * 1000;
/** At most this many asks to see their day reach one person in a day, from everyone together. */
export const MAX_HISTORY_ASKS_PER_DAY = 3;
/** An ask can be answered for as long as the asker has to wait to ask again. */
export const HISTORY_ANSWER_WITHIN_MS = HISTORY_ASK_GAP_MS;

export type HistoryAnswer = 'yes' | 'notNow';
export const HISTORY_ANSWERS: readonly HistoryAnswer[] = ['yes', 'notNow'];

/**
 * `waybi/historyAsks/{owner}/{asker}`: written only by the server. The owner reads it all; the asker reads only
 * `askedAt`, so a Not now and no answer look the same to them even in the database (a Yes reaches them through
 * `waybi/historyYes/{owner}/{asker}`).
 */
export type HistoryAskRecord = {
  askedAt: number;
  answer?: HistoryAnswer;
  answeredAt?: number;
};

/** A yes as `waybi/historyStart` and `waybi/historyYes` keep it: the day it counts from, in the owner's zone. */
export type DayChoice = { day: string; at: number };

export type HistoryAskStore = {
  circlesOf(uid: string): Promise<string[]>;
  /** Whether the owner set this person to Never for Looks, which stops every ask from them. */
  turnedOff(owner: string, asker: string): Promise<boolean>;
  /** Whether the owner's day already reaches the asker (`waybi/access/{owner}/{asker}/history`). */
  dayReaches(owner: string, asker: string): Promise<boolean>;
  /** How many asks to see their day reached `owner` since `sinceMs`, from anyone. */
  asksSince(owner: string, sinceMs: number): Promise<number>;
  readAsk(owner: string, asker: string): Promise<HistoryAskRecord | null>;
  /** Writes the ask only if none was made within the gap; false when one was. */
  claimAsk(owner: string, asker: string, nowMs: number): Promise<boolean>;
  /** Records the answer only if the ask is still unanswered; false when it was answered already. */
  claimAnswer(
    owner: string,
    asker: string,
    answer: HistoryAnswer,
    nowMs: number,
  ): Promise<boolean>;
  /** Today's day key (YYYY-MM-DD) in the owner's day history zone. */
  todayFor(owner: string, nowMs: number): Promise<string>;
  /** Writes `waybi/historyYes/{owner}/{viewer}`. */
  writeYes(owner: string, viewer: string, choice: DayChoice): Promise<void>;
  /** Writes `waybi/historyStart/{owner}` unless one is already there; an earlier yes keeps its day. */
  writeStartIfNone(owner: string, choice: DayChoice): Promise<void>;
};

export type HistoryRefusal =
  | 'self'
  | 'notConnected'
  | 'turnedOff'
  | 'alreadyShared'
  | 'tooSoon'
  | 'tooManyAsks'
  | 'noAsk'
  | 'answered'
  | 'expired'
  | 'badAnswer';

export type HistoryAskResult =
  { ok: true } | { ok: false; reason: HistoryRefusal };

const DAY_MS = 24 * 60 * 60 * 1000;

/** Someone may ask only a person they share a circle with. */
async function connected(
  store: HistoryAskStore,
  asker: string,
  owner: string,
): Promise<boolean> {
  const [mine, theirs] = await Promise.all([
    store.circlesOf(asker),
    store.circlesOf(owner),
  ]);
  return mine.some((cid) => theirs.includes(cid));
}

export async function askForDay(
  store: HistoryAskStore,
  asker: string,
  owner: string,
  nowMs: number,
): Promise<HistoryAskResult> {
  if (asker === owner) return { ok: false, reason: 'self' };
  if (!(await connected(store, asker, owner)))
    return { ok: false, reason: 'notConnected' };
  // Never says no to every ask from this person, without telling them so: their refusal reads like any other.
  if (await store.turnedOff(owner, asker))
    return { ok: false, reason: 'turnedOff' };
  if (await store.dayReaches(owner, asker))
    return { ok: false, reason: 'alreadyShared' };
  if (
    (await store.asksSince(owner, nowMs - DAY_MS)) >= MAX_HISTORY_ASKS_PER_DAY
  )
    return { ok: false, reason: 'tooManyAsks' };
  if (!(await store.claimAsk(owner, asker, nowMs)))
    return { ok: false, reason: 'tooSoon' };
  return { ok: true };
}

export type HistoryAnswerResult =
  | { ok: true; day?: string; tellAsker: boolean }
  | { ok: false; reason: HistoryRefusal };

export async function answerDayAsk(
  store: HistoryAskStore,
  owner: string,
  asker: string,
  raw: unknown,
  nowMs: number,
): Promise<HistoryAnswerResult> {
  if (!HISTORY_ANSWERS.includes(raw as HistoryAnswer))
    return { ok: false, reason: 'badAnswer' };
  const choice = raw as HistoryAnswer;
  const record = await store.readAsk(owner, asker);
  if (!record) return { ok: false, reason: 'noAsk' };
  if (record.answer) return { ok: false, reason: 'answered' };
  if (nowMs - record.askedAt > HISTORY_ANSWER_WITHIN_MS)
    return { ok: false, reason: 'expired' };
  // Leaving every shared circle since the ask ends the right to their day through it.
  if (choice === 'yes' && !(await connected(store, asker, owner)))
    return { ok: false, reason: 'notConnected' };
  if (!(await store.claimAnswer(owner, asker, choice, nowMs)))
    return { ok: false, reason: 'answered' };
  if (choice === 'notNow') return { ok: true, tellAsker: false };
  // Their own tap: from today on, for this one person.
  const yes = { day: await store.todayFor(owner, nowMs), at: nowMs };
  await store.writeStartIfNone(owner, yes);
  await store.writeYes(owner, asker, yes);
  return { ok: true, day: yes.day, tellAsker: true };
}

export function dayAskPush(askerName: string, askerUid: string): WaybiPush {
  const name = firstName(askerName);
  return {
    title: `${name} asked to see your day`,
    body: `Tap to choose. Only ${name} would see it, from today on.`,
    path: `/day-ask/${askerUid}`,
    collapseKey: `dayask-${askerUid.slice(0, 40)}`,
    ttlSeconds: 24 * 60 * 60,
  };
}

/** What the asker hears after a yes. A Not now is never told (owner, Dec 25: "No" and no answer look the same). */
export function dayYesPush(ownerName: string, ownerUid: string): WaybiPush {
  return {
    title: `${firstName(ownerName)} is sharing their day with you`,
    body: 'Tap to see where they stopped today.',
    path: `/person/${ownerUid}`,
    collapseKey: `dayyes-${ownerUid.slice(0, 40)}`,
    ttlSeconds: 24 * 60 * 60,
  };
}

/** An ended ask (answered, or past its 7 days) is deleted by the daily job within 30 days of ending. */
export const ENDED_ASK_KEPT_MS = 29 * DAY_MS;

/** When an ask ended: its answer, or the end of its 7 days to answer. Null for a record that is no ask at all. */
export function askEndedAt(value: unknown): number | null {
  if (typeof value !== 'object' || value === null) return null;
  const { askedAt, answeredAt } = value as Record<string, unknown>;
  if (typeof askedAt !== 'number') return null;
  return typeof answeredAt === 'number'
    ? answeredAt
    : askedAt + HISTORY_ANSWER_WITHIN_MS;
}

/** Whether the daily job deletes this record: it ended 29 days ago or more, or it isn't an ask at all. */
export const askIsDone = (value: unknown, nowMs: number): boolean => {
  const ended = askEndedAt(value);
  return ended === null || nowMs - ended >= ENDED_ASK_KEPT_MS;
};

/** What the daily job and the leave-a-circle trigger need, so scripts/checks/waybiHistoryAsk.ts runs them on plain objects. */
export type DayAskRetentionStore = {
  /** Everyone with asks made to them (the keys of `waybi/historyAsks`). */
  askOwners(): Promise<string[]>;
  /** The asks made to `owner`, by asker. */
  asksTo(owner: string): Promise<Record<string, unknown>>;
  /**
   * Deletes `waybi/historyAsks/{owner}/{asker}` in a transaction, only if `done` still holds for what is there then,
   * so a new ask written meanwhile is never lost. True when it was deleted.
   */
  removeAskIf(
    owner: string,
    asker: string,
    done: (value: unknown) => boolean,
  ): Promise<boolean>;
  /** Everyone who gave a yes (the keys of `waybi/historyYes`). */
  yesOwners(): Promise<string[]>;
  /** The people `owner` said yes to. */
  yesesOf(owner: string): Promise<string[]>;
  /** Everyone in the circle now. */
  membersOf(cid: string): Promise<string[]>;
  /** Whether the two are both in any circle, at any level, a break included. */
  shareACircle(a: string, b: string): Promise<boolean>;
  /** Removes both people's yes to each other. */
  removeYeses(a: string, b: string): Promise<void>;
};

/**
 * After `uid` leaves `cid` or is taken out of it: a yes between them and anyone they no longer share any circle with
 * is removed, both ways, so coming back together means being asked again. A break isn't leaving, so it keeps the yes.
 * Mirrors forgetChoicesNoLongerShared for Looks. Returns how many pairs were cleared.
 */
export async function forgetYesesNoLongerShared(
  store: DayAskRetentionStore,
  uid: string,
  cid: string,
): Promise<number> {
  // The circle's others come from the circle; a circle that is gone leaves only `uid`'s own yeses to go by, and each
  // other member's own leaving runs this for them too.
  const [mine, members] = await Promise.all([
    store.yesesOf(uid),
    store.membersOf(cid),
  ]);
  const others = [...new Set([...mine, ...members])].filter((o) => o !== uid);
  const cleared = await Promise.all(
    others.map(async (other) => {
      if (await store.shareACircle(uid, other)) return false;
      await store.removeYeses(uid, other);
      return true;
    }),
  );
  return cleared.filter(Boolean).length;
}

export type DayAskPruneResult = {
  asks: number;
  yeses: number;
  /** True when the run stopped at its deadline; the next day's run carries on. */
  stopped: boolean;
};

/**
 * The daily job: deletes every ask that ended 29 days ago or more (so within 30 days of ending), and every yes between
 * two people who no longer share a circle (a leave the trigger missed). Stops starting new people at `deadlineMs`.
 */
export async function pruneDayAsks(
  store: DayAskRetentionStore,
  nowMs: number,
  {
    deadlineMs = Number.POSITIVE_INFINITY,
    clock = Date.now,
  }: { deadlineMs?: number; clock?: () => number } = {},
): Promise<DayAskPruneResult> {
  let asks = 0;
  let yeses = 0;
  for (const owner of await store.askOwners()) {
    if (clock() >= deadlineMs) return { asks, yeses, stopped: true };
    for (const [asker, value] of Object.entries(await store.asksTo(owner)))
      if (
        askIsDone(value, nowMs) &&
        (await store.removeAskIf(owner, asker, (v) => askIsDone(v, nowMs)))
      )
        asks += 1;
  }
  for (const owner of await store.yesOwners()) {
    if (clock() >= deadlineMs) return { asks, yeses, stopped: true };
    for (const viewer of await store.yesesOf(owner)) {
      if (viewer === owner || (await store.shareACircle(owner, viewer)))
        continue;
      await store.removeYeses(owner, viewer);
      yeses += 1;
    }
  }
  return { asks, yeses, stopped: false };
}
