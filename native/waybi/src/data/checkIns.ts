// Ask to check in, as the app reads it (#1679, #1711). `waybi/checkIns/{owner}/{asker}` is written only by the
// functions (functions/src/apps/waybi/checkIn.ts) and read by those two people alone. Pure, with no Firebase import,
// so scripts/checkCheckIns.mjs runs it with Node's type stripping.

/** How long the server keeps each ask's time on the record (its `ASK_HISTORY_MS`). */
export const ASK_HISTORY_MS = 24 * 60 * 60 * 1000;

/** What the asked person tapped. Not now is never on the record, since the asker reads it. */
export type CheckInAnswer = 'live' | 'ok';

/** `waybi/checkIns/{owner}/{asker}`: the latest ask, its answer if any, and every ask time in the last day. */
export type CheckInRecord = {
  askedAt: number;
  answer: CheckInAnswer | null;
  answeredAt: number | null;
  /** Ask times in ms, oldest first. */
  asks: number[];
};

/** The record from the database's value, or null when there is none or it isn't one. */
export function readCheckIn(value: unknown): CheckInRecord | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as { askedAt?: unknown; answer?: unknown; answeredAt?: unknown; asks?: unknown };
  if (typeof v.askedAt !== 'number') return null;
  const keys = v.asks && typeof v.asks === 'object' ? Object.keys(v.asks) : [];
  const asks = keys.map(Number).filter((t) => Number.isSafeInteger(t));
  // A record written before ask times were kept still counts its one ask.
  if (!asks.includes(v.askedAt)) asks.push(v.askedAt);
  const answer = v.answer === 'live' || v.answer === 'ok' ? v.answer : null;
  return {
    askedAt: v.askedAt,
    answer,
    answeredAt: answer && typeof v.answeredAt === 'number' ? v.answeredAt : null,
    asks: asks.sort((a, b) => a - b),
  };
}

/** For "Asked 3 times today": the asks in the last 24 hours (as the server counts them, a day ago included) and when the latest was, or null with none. */
export function recentAsks(record: CheckInRecord | null, nowMs: number): { count: number; lastAt: number | null } {
  const recent = (record?.asks ?? []).filter((t) => t >= nowMs - ASK_HISTORY_MS && t <= nowMs);
  return { count: recent.length, lastAt: recent.length ? recent[recent.length - 1] : null };
}

/** What askWaybiCheckIn answers: when it was asked, whether a phone of theirs got it, and this asker's asks today. */
export type AskReply = {
  askedAt: number;
  delivery: 'sent' | 'noPhone' | 'failed';
  delivered: boolean;
  recentAsks: number;
};

/** The callable's answer read defensively, or null when it isn't one (an older server). */
export function readAskReply(value: unknown): AskReply | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<Record<keyof AskReply, unknown>>;
  if (typeof v.askedAt !== 'number' || typeof v.recentAsks !== 'number') return null;
  const delivery = v.delivery === 'sent' || v.delivery === 'noPhone' || v.delivery === 'failed' ? v.delivery : null;
  if (!delivery) return null;
  return { askedAt: v.askedAt, delivery, delivered: delivery === 'sent', recentAsks: v.recentAsks };
}
