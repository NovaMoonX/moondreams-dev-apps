// Sharing with one person for a while (#1598; canvas "Share for a while": 1 hour, Rest of today, Until a time I pick;
// "You can stop sooner any time"), and the Sharing tab's "who sees you" rows. Pure, with no imports, so
// scripts/checkShares.mjs runs it on a fixed clock.
//
// The rows come from the same records the rules read (`waybi/access` from the server for circles, `waybi/direct` for
// one-to-one shares, each re-checked here against the clock), so the tab can never show less sharing than the
// database allows: a running share is listed until the moment the rules stop it.

/** The rules' cap on a one-to-one share (`database.rules.json`, `waybi/direct`). */
export const MAX_SHARE_MS = 7 * 24 * 60 * 60 * 1000;
/** The shortest share worth starting: a pick closer than this to now asks again. */
export const MIN_SHARE_MS = 5 * 60 * 1000;
/**
 * The latest end the picker offers: the cap less a margin, because the rules measure it from the server's clock and a
 * phone a little ahead would otherwise be refused. Pass `nowMs` as the server's time (phone clock plus
 * `.info/serverTimeOffset`) where it's known.
 */
export const LATEST_PICK_MS = MAX_SHARE_MS - MIN_SHARE_MS;

export type ShareChoice = { kind: 'hour' } | { kind: 'restOfToday' } | { kind: 'until'; atMs: number };

export type ShareEnd = { ok: true; untilMs: number } | { ok: false; reason: 'tooSoon' | 'tooFar' };

/**
 * When a share picked now ends. "Rest of today" ends at the phone's next midnight; picked late in the evening it still
 * runs at least the shortest share, so it never ends before it starts. "Until a time" is checked against the rules'
 * cap and refused rather than cut short, so nobody shares longer or shorter than they chose without being told.
 */
export function shareEnd(choice: ShareChoice, nowMs: number, nextMidnightMs: number): ShareEnd {
  if (choice.kind === 'hour') return { ok: true, untilMs: nowMs + 60 * 60 * 1000 };
  if (choice.kind === 'restOfToday') return { ok: true, untilMs: Math.max(nextMidnightMs, nowMs + MIN_SHARE_MS) };
  if (choice.atMs - nowMs < MIN_SHARE_MS) return { ok: false, reason: 'tooSoon' };
  if (choice.atMs - nowMs > LATEST_PICK_MS) return { ok: false, reason: 'tooFar' };
  return { ok: true, untilMs: choice.atMs };
}

/** The phone's next local midnight after `nowMs`, read from a Date so the phone's own time zone and DST count. */
export function nextLocalMidnight(nowMs: number): number {
  const d = new Date(nowMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

export type Grant = { via: string; from: number } | null;
export type ViewerGrant = { viewerUid: string; stream: Grant; spot: Grant; places: Grant; goLive?: Grant };
export type MyShare = { otherUid: string; until: number; note: string | null };
/**
 * The person's own member record in each circle (`waybi/circles/{cid}/members/{me}`), by circle id. The server writes a
 * Go Live grant with `from: 0` whatever the break, and the rules check the Go Live's end and the break at read time, so
 * this list checks them too.
 */
export type MyCircleRecords = Record<string, { goLiveUntil: number | null; breakUntil: number | null }>;

/** What one person can see of you now: the most of any circle and any running one-to-one share. */
export type Sees = 'live' | 'spot' | 'places';
export type WhoSeesRow = {
  uid: string;
  sees: Sees;
  /** Circles they see you through (ids), each with what it grants now. */
  circles: string[];
  /** Your running one-to-one share with them, if any. */
  share: { until: number; note: string | null } | null;
};

const RANK: Record<Sees, number> = { places: 1, spot: 2, live: 3 };
const more = (a: Sees | null, b: Sees | null) => (a === null ? b : b === null ? a : RANK[a] >= RANK[b] ? a : b);
const on = (g: Grant | undefined, nowMs: number) => !!g && g.from <= nowMs;

/** A Go Live grant gives Live only while that circle's Go Live runs and no break is on there, as the rules check. */
function goLiveOn(g: Grant | undefined, mine: MyCircleRecords, nowMs: number): boolean {
  if (!on(g, nowMs)) return false;
  const rec = mine[g!.via];
  return !!rec && (rec.goLiveUntil ?? 0) > nowMs && (rec.breakUntil ?? 0) <= nowMs;
}

/** The grant's parts that give something now: a part whose break hasn't ended yet (`from` ahead) gives nothing yet. */
function liveParts(g: ViewerGrant, mine: MyCircleRecords, nowMs: number) {
  return {
    stream: on(g.stream, nowMs) ? g.stream : null,
    goLive: goLiveOn(g.goLive ?? undefined, mine, nowMs) ? g.goLive! : null,
    spot: on(g.spot, nowMs) ? g.spot : null,
    places: on(g.places, nowMs) ? g.places : null,
  };
}

function circleSees(g: ViewerGrant, mine: MyCircleRecords, nowMs: number): Sees | null {
  const p = liveParts(g, mine, nowMs);
  if (p.stream || p.goLive) return 'live';
  if (p.spot) return 'spot';
  if (p.places) return 'places';
  return null;
}

/**
 * Everyone who can see you now, most first then soonest-ending share: the "who sees you" list. A one-to-one share is
 * the live spot (the rules let a running share read Live), so it lists as Live until its end.
 */
export function whoSeesMe(
  grants: ViewerGrant[],
  shares: MyShare[],
  mine: MyCircleRecords,
  nowMs: number,
): WhoSeesRow[] {
  const rows = new Map<string, WhoSeesRow>();
  for (const g of grants) {
    const sees = circleSees(g, mine, nowMs);
    if (sees === null) continue;
    const p = liveParts(g, mine, nowMs);
    const via = [p.stream, p.goLive, p.spot, p.places].filter((x) => !!x).map((x) => x!.via);
    rows.set(g.viewerUid, { uid: g.viewerUid, sees, circles: [...new Set(via)], share: null });
  }
  for (const s of shares) {
    if (s.until <= nowMs) continue;
    const row = rows.get(s.otherUid);
    rows.set(s.otherUid, {
      uid: s.otherUid,
      sees: more(row?.sees ?? null, 'live')!,
      circles: row?.circles ?? [],
      share: { until: s.until, note: s.note },
    });
  }
  return [...rows.values()].sort(
    (a, b) =>
      RANK[b.sees] - RANK[a.sees] ||
      (a.share?.until ?? Infinity) - (b.share?.until ?? Infinity) ||
      a.uid.localeCompare(b.uid),
  );
}

/** When the list next changes on its own (a share, a Go Live or a break ends), so the screen can redraw then. */
export function nextChangeAt(
  grants: ViewerGrant[],
  shares: MyShare[],
  mine: MyCircleRecords,
  nowMs: number,
): number | null {
  const times = [
    ...shares.map((s) => s.until),
    ...grants.flatMap((g) => [g.stream, g.goLive, g.spot, g.places].map((x) => x?.from ?? 0)),
    ...grants.flatMap((g) => {
      const rec = g.goLive ? mine[g.goLive.via] : undefined;
      return rec ? [rec.goLiveUntil ?? 0, rec.breakUntil ?? 0] : [];
    }),
  ].filter((t) => t > nowMs);
  return times.length === 0 ? null : Math.min(...times);
}
