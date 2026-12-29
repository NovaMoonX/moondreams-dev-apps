// Reports waiting on the phone, for a report made with no signal or one the server couldn't take yet. Pure: the app
// keeps the list and the pictures and does the sending. A report leaves the list only when the server has it, the
// server says it will never take it, or the person removes it.

export type WaitingReport<T> = {
  /** Made once on the phone and sent with every try, so a report that arrived but wasn't answered isn't kept twice. */
  key: string;
  madeAtMs: number;
  tries: number;
  /** When the last try ended, which the wait before the next one counts from. */
  lastTryMs: number | null;
  /** When it began: one that hangs with no signal can end after the signal is back, and still never had it. */
  lastTryFromMs?: number;
  report: T;
};

/** The most that wait at once: each can hold a picture. */
export const MAX_WAITING = 10;

const FIRST_WAIT_MS = 30_000;
const LONGEST_WAIT_MS = 60 * 60_000;
/** Tries that reached the server before it stops trying by itself (about two days); the person is told and can try again. */
export const MAX_TRIES = 50;

/** Adds a report, or answers null when the list is full: the person is told, and nothing older is dropped for it. */
export function addWaiting<T>(
  all: readonly WaitingReport<T>[],
  report: { key: string; madeAtMs: number; report: T },
): WaitingReport<T>[] | null {
  if (all.some((waiting) => waiting.key === report.key)) return [...all];
  if (all.length >= MAX_WAITING) return null;
  return [...all, { ...report, tries: 0, lastTryMs: null }];
}

const waitAfter = (tries: number) => Math.min(FIRST_WAIT_MS * 2 ** Math.max(0, tries - 1), LONGEST_WAIT_MS);

/** Whether a report has used up its tries: it stays on the phone, and the person is asked what to do with it. */
export const isStuck = <T>(waiting: WaitingReport<T>) => waiting.tries >= MAX_TRIES;

/**
 * The oldest report due a try now, or null.
 * `backOnlineAtMs` is when the signal last came back: a report with no try begun since then goes at once, whatever its
 * wait.
 */
export function nextToSend<T>(
  all: readonly WaitingReport<T>[],
  nowMs: number,
  backOnlineAtMs: number | null = null,
): WaitingReport<T> | null {
  const isDue = ({ tries, lastTryMs, lastTryFromMs }: WaitingReport<T>) =>
    lastTryMs === null ||
    (backOnlineAtMs !== null && (lastTryFromMs ?? lastTryMs) < backOnlineAtMs) ||
    nowMs < lastTryMs ||
    nowMs - lastTryMs >= waitAfter(tries);
  return [...all].sort((a, b) => a.madeAtMs - b.madeAtMs).find((waiting) => !isStuck(waiting) && isDue(waiting)) ?? null;
}

/**
 * The list after a try: gone once `sent` or `refused` for good, kept and counted on `later`, and kept but not counted
 * on `unreached`, so time without a signal uses up no tries.
 */
export function afterTry<T>(
  all: readonly WaitingReport<T>[],
  key: string,
  outcome: 'sent' | 'refused' | 'later' | 'unreached',
  nowMs: number,
  startedAtMs = nowMs,
): WaitingReport<T>[] {
  if (outcome === 'sent' || outcome === 'refused') return all.filter((waiting) => waiting.key !== key);
  const used = outcome === 'later' ? 1 : 0;
  return all.map((waiting) =>
    waiting.key === key ? { ...waiting, tries: waiting.tries + used, lastTryMs: nowMs, lastTryFromMs: startedAtMs } : waiting,
  );
}

/** A send that needs a signal says so after this long, though the try itself goes on. */
const SLOW_MS = 5_000;
/** As long again when the phone still thinks it's connected: a dropped signal can take most of a minute to notice. */
const SLOW_CONNECTED_MS = 10_000;

/**
 * Whether a send still running should be shown as waiting for a signal. A picture on a live connection is only slow, so
 * it stays on its way. This changes what a screen says, never the send: that one try runs to its end.
 */
export const looksOffline = (sendingForMs: number, isConnected: boolean, hasPicture: boolean): boolean =>
  isConnected ? !hasPicture && sendingForMs >= SLOW_CONNECTED_MS : sendingForMs >= SLOW_MS;

/** Starts a stuck report's tries over, when the person asks for it. */
export const tryAgain = <T>(all: readonly WaitingReport<T>[], key: string): WaitingReport<T>[] =>
  all.map((waiting) => (waiting.key === key ? { ...waiting, tries: 0, lastTryMs: null } : waiting));
