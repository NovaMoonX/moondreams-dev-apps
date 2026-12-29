// Ask to check in (#1679): from someone's page, ask how they are. They get "Mom is asking how you are" and answer with
// Go Live for 1 hour, I'm OK or Not now; their tap is the consent, and nothing changes on their phone or in what they
// share until they tap, also on a break or at Nothing (owner, Dec 21). Never an emergency service: the screens say
// to call emergency services in an emergency (Apple 5.1.5). Pure, with a store, so scripts/checks/waybiCheckIn.ts runs
// it on a fixed clock.
//
// One choice here waits on the owner (lane note, Dec 22), kept in one place: Not now tells the asker nothing
// (`replyFor`), so nobody reads worry into it.

import type { AskDelivery } from './blocks.js';
import type { WaybiPush } from './waybiPush.js';

/** One ask per person per this long, so asking can't turn into a stream of pings. */
export const ASK_GAP_MS = 10 * 60 * 1000;
/** An ask can be answered for a day; after that the answer would be stale. */
export const ANSWER_WITHIN_MS = 24 * 60 * 60 * 1000;
/** At most this many asks reach one person in an hour, from everyone together, so a big circle can't flood them. */
export const MAX_ASKS_PER_HOUR = 3;
/** How long Go Live from an ask lasts. */
export const ANSWER_LIVE_MS = 60 * 60 * 1000;

export type Answer = 'live' | 'ok' | 'notNow';
export const ANSWERS: readonly Answer[] = ['live', 'ok', 'notNow'];

export type CheckInRecord = {
  askedAt: number;
  answer?: Answer;
  answeredAt?: number;
};

export type CheckInStore = {
  circlesOf(uid: string): Promise<string[]>;
  /** Whether `owner` runs a one-to-one share to `viewer` now (the owner's own grant, never the asker's). */
  sharesWith(owner: string, viewer: string, nowMs: number): Promise<boolean>;
  /** How many asks reached `owner` since `sinceMs`. One by someone `owner` blocked counts only for that `asker`. */
  asksSince(owner: string, sinceMs: number, asker: string): Promise<number>;
  /** How a message from `from` to `to` goes out, by who blocked whom (`askDelivery`, blocks.ts). */
  delivery(from: string, to: string): Promise<AskDelivery>;
  readAsk(owner: string, asker: string): Promise<CheckInRecord | null>;
  /** Writes the ask only if none was made within the gap; false when one was. */
  claimAsk(owner: string, asker: string, nowMs: number): Promise<boolean>;
  /** Records the answer only if the ask is still unanswered; false when it was answered already. */
  claimAnswer(
    owner: string,
    asker: string,
    answer: Answer,
    nowMs: number,
  ): Promise<boolean>;
  /** The one-to-one share's end time now, or null. */
  directUntil(owner: string, viewer: string): Promise<number | null>;
  writeDirect(
    owner: string,
    viewer: string,
    untilMs: number,
    nowMs: number,
  ): Promise<void>;
};

export type Refusal =
  | 'self'
  | 'notConnected'
  /** Only ever for the person who made the block. */
  | 'blocked'
  | 'tooSoon'
  | 'tooManyAsks'
  | 'noAsk'
  | 'answered'
  | 'expired'
  | 'badAnswer';

/** `rehearse`: the person asked blocked the asker, so everything runs but no phone is reached (blocks.ts). */
export type AskResult =
  | { ok: true; rehearse: boolean }
  | { ok: false; reason: Refusal };

/**
 * Someone may ask `owner` only on something `owner` granted: a circle they're both in, or `owner`'s own running
 * one-to-one share to them. A share the asker runs to `owner` doesn't count, since anyone can make one alone.
 */
export async function mayAsk(
  store: CheckInStore,
  asker: string,
  owner: string,
  nowMs: number,
): Promise<boolean> {
  const [mine, theirs] = await Promise.all([
    store.circlesOf(asker),
    store.circlesOf(owner),
  ]);
  return (
    mine.some((cid) => theirs.includes(cid)) ||
    store.sharesWith(owner, asker, nowMs)
  );
}

export async function ask(
  store: CheckInStore,
  asker: string,
  owner: string,
  nowMs: number,
): Promise<AskResult> {
  if (asker === owner) return { ok: false, reason: 'self' };
  if (!(await mayAsk(store, asker, owner, nowMs)))
    return { ok: false, reason: 'notConnected' };
  const delivery = await store.delivery(asker, owner);
  if (delivery === 'refuse') return { ok: false, reason: 'blocked' };
  if (
    (await store.asksSince(owner, nowMs - 60 * 60 * 1000, asker)) >=
    MAX_ASKS_PER_HOUR
  )
    return { ok: false, reason: 'tooManyAsks' };
  if (!(await store.claimAsk(owner, asker, nowMs)))
    return { ok: false, reason: 'tooSoon' };
  return { ok: true, rehearse: delivery === 'rehearse' };
}

export type AnswerResult =
  | { ok: true; liveUntil?: number; tellAsker: boolean; rehearse: boolean }
  | { ok: false; reason: Refusal };

export async function answer(
  store: CheckInStore,
  owner: string,
  asker: string,
  raw: unknown,
  nowMs: number,
): Promise<AnswerResult> {
  if (!ANSWERS.includes(raw as Answer))
    return { ok: false, reason: 'badAnswer' };
  const choice = raw as Answer;
  const record = await store.readAsk(owner, asker);
  if (!record) return { ok: false, reason: 'noAsk' };
  if (record.answer) return { ok: false, reason: 'answered' };
  if (nowMs - record.askedAt > ANSWER_WITHIN_MS)
    return { ok: false, reason: 'expired' };
  const delivery = await store.delivery(owner, asker);
  if (delivery === 'refuse') return { ok: false, reason: 'blocked' };
  const rehearse = delivery === 'rehearse';
  // Leaving a circle since the ask ends the right to see them Live through this answer.
  if (choice === 'live' && !(await mayAsk(store, asker, owner, nowMs)))
    return { ok: false, reason: 'notConnected' };
  if (!(await store.claimAnswer(owner, asker, choice, nowMs)))
    return { ok: false, reason: 'answered' };
  if (choice !== 'live')
    return { ok: true, tellAsker: replyFor(choice) !== null, rehearse };
  // Their own tap: a one-to-one share for an hour, never shortening one that already runs longer.
  const until = Math.max(
    (await store.directUntil(owner, asker)) ?? 0,
    nowMs + ANSWER_LIVE_MS,
  );
  await store.writeDirect(owner, asker, until, nowMs);
  return { ok: true, liveUntil: until, tellAsker: true, rehearse };
}

export const firstName = (name: string) =>
  name.trim().split(/\s+/)[0] || 'Someone';

export function askPush(askerName: string, askerUid: string): WaybiPush {
  return {
    title: `${firstName(askerName)} is asking how you are`,
    body: 'Tap to answer: Go Live for 1 hour, or say you’re OK.',
    path: `/check-in/${askerUid}`,
    collapseKey: `checkin-${askerUid.slice(0, 40)}`,
    ttlSeconds: 60 * 60,
  };
}

/** What the asker hears back, or null for an answer that tells them nothing (the owner's pick waiting). */
export function replyFor(
  choice: Answer,
): ((ownerName: string, ownerUid: string) => WaybiPush) | null {
  if (choice === 'notNow') return null;
  return (ownerName, ownerUid) => ({
    title:
      choice === 'live'
        ? `${firstName(ownerName)} is Live for you`
        : `${firstName(ownerName)} says they’re OK`,
    body:
      choice === 'live'
        ? 'Tap to see them on the map.'
        : 'They answered your check-in.',
    path: `/person/${ownerUid}`,
    collapseKey: `checkin-reply-${ownerUid.slice(0, 32)}`,
    ttlSeconds: 60 * 60,
  });
}
