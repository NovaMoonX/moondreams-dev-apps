// A level change or a break made with no signal, kept on the phone until the server has it (#1832). Without this,
// the database keeps the change only in memory: if Waybi closes first, it is lost, and the circle goes on seeing the
// person as before. Pure, with no imports, so scripts/checkPending.mjs runs it on a fixed clock.

type Level = 'stream' | 'live' | 'places' | 'nothing';

/** One waiting change for one circle. A break ending with **I'm back** waits as `breakUntil: null`. */
export type Pending = (
  | { cid: string; field: 'level'; value: Level; was: Level; atMs: number }
  | { cid: string; field: 'breakUntil'; value: number | null; was: number | null; atMs: number }
) & {
  /**
   * The offline stretch (Nova's yes, Dec 31): from the first pick in this run that showed the circle less than the
   * server had, to the pick that stopped doing so (no `lessTo` while it still does). It goes up with the pick, or on its
   * own when the picks cancel out, and the phone's uploads wait for it, so the server cuts this time out of every shared
   * day however late the signal came back.
   */
  lessFrom?: number;
  lessTo?: number;
};

/** What the server holds for the person in that circle, or null when they're no longer in it. */
export type ServerMember = { level: Level; breakUntil: number | null } | null;

/** Waiting changes, by circle and field: only the newest pick for each counts. */
export type PendingSet = Record<string, Pending>;

export const pendingKey = (p: Pick<Pending, 'cid' | 'field'>) => `${p.cid}:${p.field}`;

/** Adds a pick, replacing any earlier one for the same circle and field. `was` stays the first one's: the server's. */
export function addPending(all: PendingSet, pick: Pending): PendingSet {
  const before = all[pendingKey(pick)];
  const was = before ? before.was : pick.was;
  const next = { ...pick, was } as Pending;
  let lessFrom = before?.lessFrom;
  let lessTo = before?.lessTo;
  if (sharesLess(next, next.value, was, pick.atMs)) {
    // Showing less again after it had stopped: one stretch from the first, which hides the part between too.
    lessFrom = lessFrom ?? pick.atMs;
    lessTo = undefined;
  } else if (lessFrom !== undefined && lessTo === undefined) {
    lessTo = pick.atMs;
  }
  delete next.lessFrom;
  delete next.lessTo;
  if (lessFrom !== undefined) next.lessFrom = lessFrom;
  if (lessTo !== undefined) next.lessTo = lessTo;
  return { ...all, [pendingKey(pick)]: next };
}

/**
 * The stretch to send for a circle, as the server takes it (`waybi/historyPicks/{uid}/{cid}`): how long ago it began and
 * ended by this phone's clock, so a clock that is set wrong cancels out. A level and a break waiting for the same circle
 * send one stretch covering both. A break that ended by itself ends the stretch at its end time. Null when none.
 */
export function stretchFor(all: PendingSet, cid: string, nowMs: number): { fromAgoMs: number; toAgoMs?: number } | null {
  let from: number | null = null;
  let to: number | null | undefined;
  for (const p of Object.values(all)) {
    if (p.cid !== cid || p.lessFrom === undefined) continue;
    from = from === null ? p.lessFrom : Math.min(from, p.lessFrom);
    const end =
      p.lessTo ?? (p.field === 'breakUntil' && typeof p.value === 'number' && p.value <= nowMs ? p.value : null);
    to = to === undefined ? end : to === null || end === null ? null : Math.max(to, end);
  }
  if (from === null) return null;
  const fromAgoMs = Math.max(0, nowMs - from);
  return to === null || to === undefined ? { fromAgoMs } : { fromAgoMs, toAgoMs: Math.min(fromAgoMs, Math.max(0, nowMs - to)) };
}

/** Takes a pick off once the server has it, unless a newer pick for the same circle and field came meanwhile. */
export function removeIfSame(all: PendingSet, sent: Pending): PendingSet {
  const now = all[pendingKey(sent)];
  if (!now || now.atMs !== sent.atMs) return all;
  const { [pendingKey(sent)]: _, ...rest } = all;
  return rest;
}

/**
 * What the server still holds for the person in `cid` while picks wait (seen Dec 24 on the Mac's iPhone check). The
 * database's own copy on the phone already shows a pick made with no signal, so it can't say what the circle still
 * sees: each waiting pick's `was` can. `local` is that copy; fields with nothing waiting come from it.
 */
export function stillOnServer(
  all: PendingSet,
  cid: string,
  local: { level: Level; breakUntil?: number | null },
): { level: Level; breakUntil: number | null } {
  const lvl = all[pendingKey({ cid, field: 'level' })];
  const brk = all[pendingKey({ cid, field: 'breakUntil' })];
  return {
    level: lvl?.field === 'level' ? lvl.was : local.level,
    breakUntil: brk?.field === 'breakUntil' ? brk.was : (local.breakUntil ?? null),
  };
}

const SHARES: Record<Level, number> = { stream: 3, live: 2, places: 1, nothing: 0 };

const breakRunning = (until: number | null, nowMs: number) => until !== null && until > nowMs;

/** Whether `a` shows the circle less than `b`. */
function sharesLess(p: Pending, a: Level | number | null, b: Level | number | null, nowMs: number): boolean {
  if (p.field === 'level') return SHARES[a as Level] < SHARES[b as Level];
  return breakRunning(a as number | null, nowMs) && !breakRunning(b as number | null, nowMs);
}

/** Whether a waiting pick shows the circle less than what it has now: uploads wait for these to go first. */
export function holdsUploads(p: Pending, nowMs: number): boolean {
  // A stretch not sent yet holds them too, even once the picks cancel out: its spots wait until the server has it.
  return sharesLess(p, p.value, p.was, nowMs) || p.lessFrom !== undefined;
}

export type Decision = 'send' | 'drop';

/**
 * What to do with a waiting pick once there's a signal:
 * - Not in the circle any more: drop it.
 * - A break that has already ended doesn't start again; one partly over keeps its real end time (it's sent as is).
 * - Already what the server holds: drop it.
 * - Changed on another phone since the pick: the newer one isn't known, so whichever shows the circle less wins.
 */
export function decide(p: Pending, server: ServerMember, nowMs: number): Decision {
  if (server === null) return 'drop';
  if (p.field === 'breakUntil' && p.value !== null && p.value <= nowMs) return 'drop';
  const there = p.field === 'level' ? server.level : server.breakUntil;
  if (there === p.value) return 'drop';
  // An "I'm back" whose break has ended on its own meanwhile has nothing left to end.
  if (p.field === 'breakUntil' && p.value === null && !breakRunning(server.breakUntil, nowMs)) return 'drop';
  const changedElsewhere = there !== p.was;
  if (!changedElsewhere) return 'send';
  return sharesLess(p, p.value, there, nowMs) ? 'send' : 'drop';
}
