// Asking to see someone's day (owner, Dec 25, drawing 4 of the day history plan): where someone's day would be, a
// person who shares a circle with them can tap "Ask Kai". Kai is notified ("Maya asked to see your day") and answers
// Yes or Not now. Yes shares Kai's day with Maya alone, from that day on, even through a circle Kai's day is off for
// (`waybi/historyYes/{owner}/{viewer}`); it is also Kai's first yes to sharing their day if they hadn't given one
// (`waybi/historyStart/{owner}`), so days before it stay private. A Not now, or no answer, tells Maya nothing: her
// button says "Asked" until she can ask again, and the two look the same to her.
//
// Limits (owner, Dec 25): one ask per pair per 7 days, at most 3 asks reaching one person in a day, and nobody the
// owner set to Never for Looks (`waybi/lookSettings/{owner}/{viewer}`, #1795) can ask. Pure, with a store, so
// scripts/checks/waybiHistoryAsk.ts runs it on a fixed clock, as checkIn.ts does for Ask to check in.

import { firstName } from './checkIn.js';
import type { AskDelivery } from './blocks.js';
import type { WaybiPush } from './waybiPush.js';

/** One ask per pair this long: a day is a bigger ask than a check-in or a 5-minute Look. */
export const HISTORY_ASK_GAP_MS = 7 * 24 * 60 * 60 * 1000;
/** At most this many asks to see their day reach one person in a day, from everyone together. */
export const MAX_HISTORY_ASKS_PER_DAY = 3;
/** An ask can be answered for as long as the asker has to wait to ask again. */
export const HISTORY_ANSWER_WITHIN_MS = HISTORY_ASK_GAP_MS;

export type HistoryAnswer = 'yes' | 'notNow';
export const HISTORY_ANSWERS: readonly HistoryAnswer[] = ['yes', 'notNow'];

/** `waybi/historyAsks/{owner}/{asker}`: written only by the server; the owner and that asker read it. */
export type HistoryAskRecord = {
  askedAt: number;
  answer?: HistoryAnswer;
  answeredAt?: number;
};

/** A yes as `waybi/historyStart` and `waybi/historyYes` keep it: the day it counts from, in the owner's zone. */
export type DayChoice = { day: string; at: number };

export type HistoryAskStore = {
  /** How a message from `from` to `to` goes out, by who blocked whom (`askDelivery`, blocks.ts). */
  delivery(from: string, to: string): Promise<AskDelivery>;
  circlesOf(uid: string): Promise<string[]>;
  /** Whether the owner set this person to Never for Looks, which stops every ask from them. */
  turnedOff(owner: string, asker: string): Promise<boolean>;
  /** Whether the owner's day already reaches the asker (`waybi/access/{owner}/{asker}/history`). */
  dayReaches(owner: string, asker: string): Promise<boolean>;
  /**
   * How many asks to see their day reached `owner` since `sinceMs`. One by someone `owner` blocked counts only for
   * that `asker`.
   */
  asksSince(owner: string, sinceMs: number, asker: string): Promise<number>;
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
  /** Only ever for the person who made the block. */
  | 'blocked'
  | 'turnedOff'
  | 'alreadyShared'
  | 'tooSoon'
  | 'tooManyAsks'
  | 'noAsk'
  | 'answered'
  | 'expired'
  | 'badAnswer';

/** `rehearse`: the person asked blocked the asker, so everything runs but no phone is reached (blocks.ts). */
export type HistoryAskResult =
  { ok: true; rehearse: boolean } | { ok: false; reason: HistoryRefusal };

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
  const delivery = await store.delivery(asker, owner);
  if (delivery === 'refuse') return { ok: false, reason: 'blocked' };
  const rehearse = delivery === 'rehearse';
  // Never says no to every ask from this person, without telling them so: their refusal reads like any other.
  if (await store.turnedOff(owner, asker))
    return { ok: false, reason: 'turnedOff' };
  // Right after a block the grant can still be there for a moment; the rules already refuse the day.
  if (!rehearse && (await store.dayReaches(owner, asker)))
    return { ok: false, reason: 'alreadyShared' };
  if (
    (await store.asksSince(owner, nowMs - DAY_MS, asker)) >=
    MAX_HISTORY_ASKS_PER_DAY
  )
    return { ok: false, reason: 'tooManyAsks' };
  if (!(await store.claimAsk(owner, asker, nowMs)))
    return { ok: false, reason: 'tooSoon' };
  return { ok: true, rehearse };
}

export type HistoryAnswerResult =
  | { ok: true; day?: string; tellAsker: boolean; rehearse: boolean }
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
  const delivery = await store.delivery(owner, asker);
  if (delivery === 'refuse') return { ok: false, reason: 'blocked' };
  const rehearse = delivery === 'rehearse';
  // Leaving every shared circle since the ask ends the right to their day through it.
  if (choice === 'yes' && !(await connected(store, asker, owner)))
    return { ok: false, reason: 'notConnected' };
  if (!(await store.claimAnswer(owner, asker, choice, nowMs)))
    return { ok: false, reason: 'answered' };
  if (choice === 'notNow') return { ok: true, tellAsker: false, rehearse };
  // Their own tap: from today on, for this one person.
  const yes = { day: await store.todayFor(owner, nowMs), at: nowMs };
  await store.writeStartIfNone(owner, yes);
  await store.writeYes(owner, asker, yes);
  return { ok: true, day: yes.day, tellAsker: true, rehearse };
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
