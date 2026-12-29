// Ask to check in (#1679): from someone's page, ask how they are. They get "Mom is asking how you are" and answer with
// Go Live for 1 hour, I'm OK or Not now; their tap is the consent, and nothing changes on their phone or in what they
// share until they tap, also on a break or at Nothing (owner, Dec 21). Never an emergency service: the screens say
// to call emergency services in an emergency (Apple 5.1.5). Pure, with a store, so scripts/checks/waybiCheckIn.ts runs
// it on a fixed clock.
//
// Not now tells the asker nothing (`replyFor`, owner, Dec 22), so nobody reads worry into it. The asker hears that
// the ask went out and whether a phone of the person's got it (`deliveryOf`), and both sides see how many times the
// asker asked in the last day: each record keeps its ask times for 24 hours (`asks`), pruned on every ask (owner,
// Dec 22: "give the person sending the request feedback that it was sent and track and display how many check ins
// were sent recently to each person").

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

/** How long each ask's time is kept on its record, for "asked 3 times today" on both sides. */
export const ASK_HISTORY_MS = 24 * 60 * 60 * 1000;

/**
 * `waybi/checkIns/{owner}/{asker}`, written only by the functions and read by those two people alone. `askedAt` and
 * the answer are the latest ask's; `asks` holds every ask in the last 24 hours, keyed by its time in ms.
 */
export type CheckInRecord = {
  askedAt: number;
  /** `live` or `ok`; Not now is never written here, since the asker reads this record. */
  answer?: Answer;
  answeredAt?: number;
  asks?: Record<string, true>;
};

/** The ask times a record holds since `sinceMs`, oldest first; a record from before `asks` counts its `askedAt`. */
export function askTimes(record: unknown, sinceMs: number): number[] {
  if (!record || typeof record !== 'object') return [];
  const r = record as { askedAt?: unknown; asks?: unknown };
  const keys = r.asks && typeof r.asks === 'object' ? Object.keys(r.asks) : [];
  const times = keys.map(Number).filter((t) => Number.isSafeInteger(t));
  if (typeof r.askedAt === 'number' && !times.includes(r.askedAt))
    times.push(r.askedAt);
  return times.filter((t) => t >= sinceMs).sort((a, b) => a - b);
}

/**
 * The record after a new ask at `nowMs`, or null when the last ask was within the gap. The answer is the last ask's,
 * so it goes; asks older than a day are pruned here, on every write.
 */
export function withAsk(record: unknown, nowMs: number): CheckInRecord | null {
  const last = (record as { askedAt?: unknown } | null)?.askedAt;
  if (typeof last === 'number' && nowMs - last < ASK_GAP_MS) return null;
  const asks: Record<string, true> = {};
  for (const t of askTimes(record, nowMs - ASK_HISTORY_MS))
    asks[String(t)] = true;
  asks[String(nowMs)] = true;
  return { askedAt: nowMs, asks };
}

/** What the asker's phone says about the push: a phone got it, the person has no phone that can get one, or it failed. */
export type Delivery = 'sent' | 'noPhone' | 'failed';

/**
 * From the push's result, or null when the send threw. A token found dead and removed isn't a failure: with nothing
 * else left, the person has no phone that can get it yet.
 */
export function deliveryOf(
  result: { sent: number; failed: number; removed: number } | null,
): Delivery {
  if (!result) return 'failed';
  if (result.sent > 0) return 'sent';
  return result.failed - result.removed > 0 ? 'failed' : 'noPhone';
}

export type CheckInStore = {
  circlesOf(uid: string): Promise<string[]>;
  /** Whether `owner` runs a one-to-one share to `viewer` now (the owner's own grant, never the asker's). */
  sharesWith(owner: string, viewer: string, nowMs: number): Promise<boolean>;
  /** How many asks reached `owner` since `sinceMs`, each ask counted (`askTimes`). One by someone `owner` blocked counts only for that `asker`. */
  asksSince(owner: string, sinceMs: number, asker: string): Promise<number>;
  /** How a message from `from` to `to` goes out, by who blocked whom (`askDelivery`, blocks.ts). */
  delivery(from: string, to: string): Promise<AskDelivery>;
  readAsk(owner: string, asker: string): Promise<CheckInRecord | null>;
  /** Writes the ask (`withAsk`) only if none was made within the gap; the record written, or null when one was. */
  claimAsk(
    owner: string,
    asker: string,
    nowMs: number,
  ): Promise<CheckInRecord | null>;
  /** Records the answer (never Not now) only if the ask is still unanswered; false when it was answered already. */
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

/**
 * On success: when it was asked and the asker's asks to this person in the last 24 hours, this one included.
 * `rehearse`: the person asked blocked the asker, so everything runs but no phone is reached (blocks.ts).
 */
export type AskResult =
  | { ok: true; askedAt: number; recentAsks: number; rehearse: boolean }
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
  const written = await store.claimAsk(owner, asker, nowMs);
  if (!written) return { ok: false, reason: 'tooSoon' };
  return {
    ok: true,
    askedAt: nowMs,
    recentAsks: askTimes(written, nowMs - ASK_HISTORY_MS).length,
    rehearse: delivery === 'rehearse',
  };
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
  // Not now writes nothing: the asker can read this record, so an answer kept on it would tell them. The ask stays
  // open, and they can still say they're OK or Go Live within the day.
  if (choice === 'notNow') return { ok: true, tellAsker: false, rehearse };
  if (!(await store.claimAnswer(owner, asker, choice, nowMs)))
    return { ok: false, reason: 'answered' };
  if (choice !== 'live') return { ok: true, tellAsker: true, rehearse };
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

/**
 * A record is kept a day after its last ask: by then the ask can't be answered (`ANSWER_WITHIN_MS`) and no ask time
 * on it counts for "asked 3 times today" (`ASK_HISTORY_MS`). The daily clean-up (checkInCleanup.ts) removes it, answer
 * and all. A record with no ask time at all is stale too, since nothing on it can be used.
 */
export const CHECK_IN_KEEP_MS = Math.max(ANSWER_WITHIN_MS, ASK_HISTORY_MS);

export function isStaleCheckIn(record: unknown, nowMs: number): boolean {
  const times = askTimes(record, Number.MIN_SAFE_INTEGER);
  if (times.length === 0) return true;
  return nowMs - times[times.length - 1] > CHECK_IN_KEEP_MS;
}

export type CheckInCleanupStore = {
  /** Everyone asked, each a key of `waybi/checkIns`. */
  owners(): Promise<string[]>;
  /** One person's records, by asker. */
  recordsOf(owner: string): Promise<Record<string, unknown>>;
  /**
   * Removes one record only if it is still stale when written (`isStaleCheckIn` again, inside a transaction), so an
   * ask made since it was read is never lost. True when it was removed.
   */
  removeIfStale(owner: string, asker: string, nowMs: number): Promise<boolean>;
};

export type CheckInCleanup = {
  owners: number;
  removed: number;
  kept: number;
  /** The owner the run stopped before, out of time; null when it went through everyone. */
  stoppedAt: string | null;
};

/** Removes every check-in record whose last ask is more than a day old. Starts no new owner past `deadlineMs`. */
export async function pruneCheckIns(
  store: CheckInCleanupStore,
  nowMs: number,
  deadlineMs: number = Number.POSITIVE_INFINITY,
  clock: () => number = Date.now,
): Promise<CheckInCleanup> {
  const result: CheckInCleanup = {
    owners: 0,
    removed: 0,
    kept: 0,
    stoppedAt: null,
  };
  for (const owner of await store.owners()) {
    if (clock() >= deadlineMs) {
      result.stoppedAt = owner;
      break;
    }
    result.owners += 1;
    for (const [asker, record] of Object.entries(
      await store.recordsOf(owner),
    )) {
      if (
        isStaleCheckIn(record, nowMs) &&
        (await store.removeIfStale(owner, asker, nowMs))
      )
        result.removed += 1;
      else result.kept += 1;
    }
  }
  return result;
}
