// Each viewer's own copy of a person's day (#1607, the owner's Dec 31 "Yes to all" on plan.md's six points). The
// owner's day (`waybi/history/{owner}/days/{day}`, historyDays.ts) is read only by them. Everyone they said yes to gets
// a copy at `waybi/historyShared/{owner}/{viewer}/days/{day}`, cut to what that viewer could see on the map at each
// moment of the day:
//
// - Live or On the map, in a circle they share: stops, trips and routes.
// - Arrive & leave: only stops at that circle's places (no coordinates, streets, trips or map), and "Away from X's
//   places" between them.
// - A break: "Took a break". Hidden, or a block: "Hidden". Phone off or no signal while they could see: "Not known".
// - Before they shared a circle, or before the owner's yes: nothing at all.
//
// So a break from Friends never reaches Family's copy as a break (Family sees what Family saw on the map then), and a
// route point from a break, a Hidden time or a block is never in any copy. To cut a day right after the fact, the server
// keeps two records only it reads: each person's level and break in each circle over time
// (`waybi/historyTimes/{uid}/{cid}/{atMs}`) and when a block started and ended (`waybi/historyBlocks/{owner}/{person}`).
// Both are kept 31 days, so a 30-day-old day can still be cut.
//
// Pure, with a store, so scripts/checks/waybiHistoryShare.ts runs it on a fixed clock.

import { distanceM, type DayEntry, type RoutePoint } from './dayHistory.js';
import { dayBounds, HISTORY_DAYS_KEPT, type StoredDay } from './historyDays.js';

/** A level as the member record keeps it: stream is Live, live is On the map, places is Arrive & leave. */
export type Level = 'stream' | 'live' | 'places' | 'nothing';

/** A person's state in one circle from `atMs` on; `level: null` once they are no longer in it. */
export type LevelMark = {
  atMs: number;
  level: Level | null;
  breakUntil: number | null;
  goLiveUntil: number | null;
};

/** A block from `fromMs`, ended at `toMs` (null while it lasts). */
export type BlockSpan = { fromMs: number; toMs: number | null };

export type CirclePlace = {
  name: string;
  lat: number;
  lng: number;
  radiusM: number;
  /** The owner turned "People can hear when I'm here" off for it. */
  quiet: boolean;
};

/** One circle the owner and the viewer have in common, with what the copy needs from it. */
export type SharedCircle = {
  cid: string;
  name: string;
  /** The owner's level and break in it over time, oldest first. */
  owner: LevelMark[];
  /** The viewer's own record in it over time: only whether they were in it counts. */
  viewer: LevelMark[];
  places: CirclePlace[];
  /**
   * Offline stretches in which the owner showed this circle less than the server had (Nova's yes, Dec 31): a level or
   * break picked with no signal reaches the server late, so the server's own marks start too late. Hidden for their
   * whole time.
   */
  stretches: BlockSpan[];
  /** The owner shares their day with this circle (their first yes, and not turned off for it). */
  sharesDay: boolean;
};

export type DayConsent = {
  /** The day of the owner's first yes (`waybi/historyStart`); nothing before it is shared with anyone. */
  startDay: string | null;
  /** The owner turned day sharing off for this one person. */
  offForViewer: boolean;
  /** The day the owner said yes to this person's ask, which shares through a circle turned off. */
  yesDay: string | null;
};

export type ViewerFacts = {
  circles: SharedCircle[];
  consent: DayConsent;
  /** The owner's blocks of this viewer. */
  blocks: BlockSpan[];
};

/** What one viewer's copy holds. Arrive & leave stops carry a place name and no coordinates. */
export type SharedEntry =
  | { kind: 'stop'; lat: number; lon: number; fromMs: number; toMs: number | null }
  | {
      kind: 'trip';
      fromMs: number;
      toMs: number;
      distanceM: number;
      ongoing: boolean;
      route?: RoutePoint[];
    }
  | { kind: 'atPlace'; place: string; fromMs: number; toMs: number | null }
  | { kind: 'away'; circle: string; fromMs: number; toMs: number }
  | { kind: 'break'; fromMs: number; toMs: number }
  | { kind: 'hidden'; fromMs: number; toMs: number }
  | { kind: 'unknown'; fromMs: number; toMs: number };

export type SharedDay = { zone: string; computedAt: number; entries: SharedEntry[] };

/** What a viewer could see of the owner at one moment. */
export type Sight =
  | { kind: 'full' }
  | { kind: 'places'; circle: SharedCircle }
  | { kind: 'break' }
  | { kind: 'hidden' }
  | { kind: 'none' };

const RANK = { full: 4, places: 3, break: 2, hidden: 1, none: 0 } as const;

/** The mark in force at `t`, or null before the first one. */
export function markAt(marks: LevelMark[], t: number): LevelMark | null {
  let found: LevelMark | null = null;
  for (const m of marks) {
    if (m.atMs <= t) found = m;
    else break;
  }
  return found;
}

const blockedAt = (blocks: BlockSpan[], t: number) =>
  blocks.some((b) => b.fromMs <= t && (b.toMs === null || t < b.toMs));

/** What the viewer could see through one circle at `t`. */
function sightIn(circle: SharedCircle, t: number): Sight {
  const own = markAt(circle.owner, t);
  const theirs = markAt(circle.viewer, t);
  if (own?.level == null || theirs?.level == null) return { kind: 'none' };
  if (blockedAt(circle.stretches ?? [], t)) return { kind: 'hidden' };
  if (own.breakUntil !== null && own.breakUntil > t) return { kind: 'break' };
  if (own.level === 'nothing') return { kind: 'hidden' };
  if (own.level === 'stream' || own.level === 'live') return { kind: 'full' };
  // Go Live lifts Arrive & leave to Live for its time.
  if (own.goLiveUntil !== null && own.goLiveUntil > t) return { kind: 'full' };
  return { kind: 'places', circle };
}

/**
 * What the viewer could see at `t`: the most any circle the owner shares their day with showed, so a break from
 * Friends leaves Family's view as it was. A block shows nothing but "Hidden".
 */
export function sightAt(
  facts: ViewerFacts,
  dayKey: string,
  t: number,
): Sight {
  const { consent } = facts;
  if (consent.offForViewer || consent.startDay === null || dayKey < consent.startDay)
    return { kind: 'none' };
  const byYes = consent.yesDay !== null && dayKey >= consent.yesDay;
  const sights = facts.circles
    .filter((c) => c.sharesDay || byYes)
    .map((c) => sightIn(c, t));
  const best = sights.reduce<Sight>(
    (a, b) => (RANK[b.kind] > RANK[a.kind] ? b : a),
    { kind: 'none' },
  );
  if (best.kind !== 'none' && blockedAt(facts.blocks, t)) return { kind: 'hidden' };
  return best;
}

/** Every moment in [from, to) when what the viewer could see may change. */
function changeTimes(facts: ViewerFacts, from: number, to: number): number[] {
  const times = new Set<number>([from]);
  const add = (t: number | null) => {
    if (t !== null && t > from && t < to) times.add(t);
  };
  for (const c of facts.circles)
    for (const m of [...c.owner, ...c.viewer]) {
      add(m.atMs);
      add(m.breakUntil);
      add(m.goLiveUntil);
    }
  for (const b of [...facts.blocks, ...facts.circles.flatMap((c) => c.stretches ?? [])]) {
    add(b.fromMs);
    add(b.toMs);
  }
  return [...times].sort((a, b) => a - b);
}

/** The day cut into stretches of one sight each, from midnight to the end of the day or now. */
export function sightSpans(
  facts: ViewerFacts,
  dayKey: string,
  from: number,
  to: number,
): { fromMs: number; toMs: number; sight: Sight }[] {
  const times = changeTimes(facts, from, to);
  const spans: { fromMs: number; toMs: number; sight: Sight }[] = [];
  times.forEach((t, i) => {
    const end = times[i + 1] ?? to;
    if (end <= t) return;
    const sight = sightAt(facts, dayKey, t);
    const last = spans[spans.length - 1];
    if (last && sameSight(last.sight, sight)) last.toMs = end;
    else spans.push({ fromMs: t, toMs: end, sight });
  });
  return spans;
}

const sameSight = (a: Sight, b: Sight) =>
  a.kind === b.kind && (a.kind !== 'places' || (b.kind === 'places' && a.circle.cid === b.circle.cid));

/** The circle place a stop was at, if any and not quiet for the owner. */
function placeOf(stop: { lat: number; lon: number }, circle: SharedCircle): string | null {
  const at = circle.places.find(
    (p) => !p.quiet && distanceM(stop, { lat: p.lat, lon: p.lng }) <= p.radiusM,
  );
  return at?.name ?? null;
}

const entryEnd = (e: DayEntry, computedAt: number) =>
  e.kind === 'stop' ? (e.toMs ?? computedAt) : e.toMs;

/** The owner's day as one viewer may see it: see the top of this file. */
export function viewerDay(
  day: StoredDay,
  dayKey: string,
  facts: ViewerFacts,
): SharedDay | null {
  const [dayStart, dayEnd] = dayBounds(dayKey, day.zone);
  const end = Math.min(dayEnd, day.computedAt);
  if (end <= dayStart) return null;
  const spans = sightSpans(facts, dayKey, dayStart, end);
  if (spans.every((s) => s.sight.kind === 'none')) return null;
  const out: SharedEntry[] = [];
  for (const span of spans) {
    const { fromMs: a, toMs: b, sight } = span;
    if (sight.kind === 'none') continue;
    if (sight.kind === 'break' || sight.kind === 'hidden') {
      out.push({ kind: sight.kind, fromMs: a, toMs: b });
      continue;
    }
    // Everything the owner's day has in this stretch, cut to it.
    let covered = a;
    for (const e of day.entries) {
      const from = Math.max(e.fromMs, a);
      const rawEnd = entryEnd(e, day.computedAt);
      const to = Math.min(rawEnd, b);
      if (to <= from && !(e.kind === 'stop' && e.toMs === null && from < b)) continue;
      // A stop still going that reaches the end of the stretch stays "here now".
      const stillGoing = e.kind === 'stop' && e.toMs === null && b >= end;
      if (sight.kind === 'full') {
        if (e.kind === 'stop')
          out.push({ kind: 'stop', lat: e.lat, lon: e.lon, fromMs: from, toMs: stillGoing ? null : to });
        else if (e.kind === 'trip') {
          // Only the route points inside this stretch: a point from a break or a Hidden time never gets in.
          const route = (e.route ?? []).filter((p) => p.atMs >= a && p.atMs < b);
          out.push({
            kind: 'trip',
            fromMs: from,
            toMs: to,
            distanceM: from === e.fromMs && to === e.toMs ? e.distanceM : (e.distanceM * (to - from)) / Math.max(1, e.toMs - e.fromMs),
            ongoing: e.ongoing && to === e.toMs,
            ...(route.length >= 2 ? { route } : {}),
          });
        } else out.push({ kind: 'unknown', fromMs: from, toMs: to });
        covered = Math.max(covered, to);
        continue;
      }
      // Arrive & leave: only time at this circle's places, never where.
      if (e.kind !== 'stop') continue;
      const place = placeOf(e, sight.circle);
      if (place === null) continue;
      if (from > covered) out.push({ kind: 'away', circle: sight.circle.name, fromMs: covered, toMs: from });
      out.push({ kind: 'atPlace', place, fromMs: from, toMs: stillGoing ? null : to });
      covered = Math.max(covered, to);
    }
    if (sight.kind === 'places' && covered < b)
      out.push({ kind: 'away', circle: sight.circle.name, fromMs: covered, toMs: b });
  }
  return { zone: day.zone, computedAt: day.computedAt, entries: out };
}

// ---- Reading what a copy needs ----

const LEVELS: ReadonlySet<string> = new Set(['stream', 'live', 'places', 'nothing']);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** The mark a member record means: null level once the record is gone. */
export function markOf(record: unknown, atMs: number): LevelMark {
  if (typeof record !== 'object' || record === null)
    return { atMs, level: null, breakUntil: null, goLiveUntil: null };
  const r = record as Record<string, unknown>;
  const level = typeof r.level === 'string' && LEVELS.has(r.level) ? (r.level as Level) : 'places';
  const goLive = typeof r.goLive === 'object' && r.goLive !== null ? (r.goLive as Record<string, unknown>) : {};
  return { atMs, level, breakUntil: num(r.breakUntil), goLiveUntil: num(goLive.until) };
}

const sameMark = (a: LevelMark | null, b: LevelMark) =>
  a !== null &&
  a.level === b.level &&
  a.breakUntil === b.breakUntil &&
  a.goLiveUntil === b.goLiveUntil;

/** A stored mark as written by `recordLevel`. */
function readMark(atKey: string, v: unknown): LevelMark | null {
  const atMs = Number(atKey);
  if (!Number.isFinite(atMs) || typeof v !== 'object' || v === null) return null;
  const r = v as Record<string, unknown>;
  const level = r.level === 'gone' ? null : typeof r.level === 'string' && LEVELS.has(r.level) ? (r.level as Level) : null;
  if (r.level !== 'gone' && level === null) return null;
  return { atMs, level, breakUntil: num(r.breakUntil), goLiveUntil: num(r.goLiveUntil) };
}

export function readMarks(value: unknown): LevelMark[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value as Record<string, unknown>)
    .flatMap(([k, v]) => {
      const m = readMark(k, v);
      return m ? [m] : [];
    })
    .sort((a, b) => a.atMs - b.atMs);
}

export function readBlocks(value: unknown): BlockSpan[] {
  if (typeof value !== 'object' || value === null) return [];
  const marks = Object.entries(value as Record<string, unknown>)
    .map(([k, v]) => ({ at: Number(k), on: v === true }))
    .filter((m) => Number.isFinite(m.at))
    .sort((a, b) => a.at - b.at);
  const spans: BlockSpan[] = [];
  for (const m of marks) {
    const open = spans[spans.length - 1];
    if (m.on && (!open || open.toMs !== null)) spans.push({ fromMs: m.at, toMs: null });
    else if (!m.on && open && open.toMs === null) open.toMs = m.at;
  }
  return spans;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayOf = (v: unknown): string | null => {
  if (typeof v !== 'object' || v === null) return null;
  const d = (v as Record<string, unknown>).day;
  return typeof d === 'string' && DAY.test(d) ? d : null;
};

// ---- The store and the runs ----

export type ShareStore = {
  read(path: string): Promise<unknown>;
  /** Sets the value, or removes it for null. */
  write(path: string, value: unknown): Promise<void>;
  /** The keys under `path` only (a shallow read), so a run never downloads what it removes. */
  keys(path: string): Promise<string[]>;
};

export const timesPath = (uid: string, cid: string) => `waybi/historyTimes/${uid}/${cid}`;
export const blocksPath = (owner: string, person: string) => `waybi/historyBlocks/${owner}/${person}`;
export const copyPath = (owner: string, viewer: string) => `waybi/historyShared/${owner}/${viewer}`;
/** The phone's newest offline stretch in a circle: written by the owner, read only by the server. */
export const picksPath = (uid: string, cid: string) => `waybi/historyPicks/${uid}/${cid}`;
/** An older stretch, kept in the server-only record once the phone sends a newer one: `s{fromMs}` = {stretchTo}. */
export const STRETCH_KEY = 's';

/** The longest a stretch may reach back: nothing older is kept anyway. */
const STRETCH_MAX_MS = (HISTORY_DAYS_KEPT + 1) * 86_400_000;

/**
 * A stretch as the phone writes it: how long before sending it began and ended, by the phone's own clock, and the
 * server's time of the write. Working back from the server's time keeps a phone clock that is set wrong from moving
 * the stretch; only a clock changed during the stretch can, and then never past the time it reached the server.
 */
export function readStretch(value: unknown): BlockSpan | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const sentAt = num(v.sentAt);
  const fromAgo = num(v.fromAgoMs);
  if (sentAt === null || fromAgo === null) return null;
  const toAgo = num(v.toAgoMs);
  const fromMs = sentAt - Math.min(Math.max(fromAgo, 0), STRETCH_MAX_MS);
  // Still showing less when sent: the member record carries it on from the server's own time.
  const toMs = toAgo === null ? sentAt : Math.min(sentAt, Math.max(fromMs, sentAt - Math.max(toAgo, 0)));
  return toMs > fromMs ? { fromMs, toMs } : null;
}

function readStretches(times: unknown, current: unknown): BlockSpan[] {
  const out: BlockSpan[] = [];
  if (typeof times === 'object' && times !== null)
    for (const [k, v] of Object.entries(times as Record<string, unknown>)) {
      if (!k.startsWith(STRETCH_KEY)) continue;
      const fromMs = Number(k.slice(STRETCH_KEY.length));
      const toMs = num((v as Record<string, unknown> | null)?.stretchTo);
      if (Number.isFinite(fromMs) && toMs !== null && toMs > fromMs) out.push({ fromMs, toMs });
    }
  const now = readStretch(current);
  if (now) out.push(now);
  return out.sort((a, b) => a.fromMs - b.fromMs);
}

/** Keeps a stretch the phone has replaced, so a copy rebuilt later still hides its time. */
export async function keepStretch(store: ShareStore, uid: string, cid: string, old: unknown): Promise<boolean> {
  const span = readStretch(old);
  if (!span) return false;
  await store.write(`${timesPath(uid, cid)}/${STRETCH_KEY}${span.fromMs}`, { stretchTo: span.toMs });
  return true;
}

/**
 * Keeps a level or break change in the server-only record: only when it differs from the last one kept, so a write to
 * the member record that changes neither (a name) adds nothing.
 */
export async function recordLevel(
  store: ShareStore,
  cid: string,
  uid: string,
  record: unknown,
  nowMs: number,
): Promise<boolean> {
  const mark = markOf(record, nowMs);
  const kept = readMarks(await store.read(timesPath(uid, cid)));
  if (sameMark(kept[kept.length - 1] ?? null, mark)) return false;
  // A first record for someone with none kept yet: their level before now isn't known, so nothing is shared from
  // before it (a missing mark reads as "not in the circle").
  await store.write(`${timesPath(uid, cid)}/${nowMs}`, {
    level: mark.level ?? 'gone',
    ...(mark.breakUntil !== null ? { breakUntil: mark.breakUntil } : {}),
    ...(mark.goLiveUntil !== null ? { goLiveUntil: mark.goLiveUntil } : {}),
  });
  return true;
}

/** Keeps when a block started (true) or ended (false). */
export async function recordBlock(
  store: ShareStore,
  owner: string,
  person: string,
  blocked: boolean,
  nowMs: number,
): Promise<void> {
  const spans = readBlocks(await store.read(blocksPath(owner, person)));
  const open = spans.length > 0 && spans[spans.length - 1].toMs === null;
  if (open === blocked) return;
  await store.write(`${blocksPath(owner, person)}/${nowMs}`, blocked);
}

async function circlesOf(store: ShareStore, uid: string): Promise<string[]> {
  const v = await store.read(`waybi/userCircles/${uid}`);
  return typeof v === 'object' && v !== null ? Object.keys(v as object) : [];
}

async function membersOf(store: ShareStore, cid: string): Promise<string[]> {
  return store.keys(`waybi/circles/${cid}/members`);
}

/** Everyone the owner shares a circle with now. */
export async function viewersOf(store: ShareStore, owner: string): Promise<string[]> {
  const all = new Set<string>();
  for (const cid of await circlesOf(store, owner))
    for (const uid of await membersOf(store, cid)) if (uid !== owner) all.add(uid);
  return [...all];
}

async function readPlaces(store: ShareStore, owner: string, cid: string): Promise<CirclePlace[]> {
  const [placesV, quietV] = await Promise.all([
    store.read(`waybi/circlePlaces/${cid}`),
    store.read(`waybi/placeQuiet/${owner}/${cid}`),
  ]);
  const quiet = typeof quietV === 'object' && quietV !== null ? (quietV as Record<string, unknown>) : {};
  if (typeof placesV !== 'object' || placesV === null) return [];
  return Object.entries(placesV as Record<string, unknown>).flatMap(([pid, raw]) => {
    const p = (raw ?? {}) as Record<string, unknown>;
    const lat = num(p.lat);
    const lng = num(p.lng);
    const radiusM = num(p.radiusM);
    if (lat === null || lng === null || radiusM === null || typeof p.name !== 'string') return [];
    return [{ name: p.name, lat, lng, radiusM, quiet: quiet[pid] === true }];
  });
}

/**
 * Someone's kept marks in a circle. With none yet (in the circle since before the server kept them), their record as it
 * is now is kept from now on, and nothing before it is ever shared: what they showed then isn't known.
 */
async function marksFor(store: ShareStore, uid: string, cid: string, nowMs: number): Promise<LevelMark[]> {
  const kept = readMarks(await store.read(timesPath(uid, cid)));
  if (kept.length > 0) return kept;
  const record = await store.read(`waybi/circles/${cid}/members/${uid}`);
  if (record === null) return [];
  await recordLevel(store, cid, uid, record, nowMs);
  return [markOf(record, nowMs)];
}

/** Everything one viewer's copies of the owner's days are cut by. */
export async function readFacts(
  store: ShareStore,
  owner: string,
  viewer: string,
  nowMs: number = Date.now(),
): Promise<ViewerFacts> {
  const [mine, theirs, startV, offV, yesV, blocksV] = await Promise.all([
    circlesOf(store, owner),
    circlesOf(store, viewer),
    store.read(`waybi/historyStart/${owner}`),
    store.read(`waybi/historyOff/${owner}`),
    store.read(`waybi/historyYes/${owner}/${viewer}`),
    store.read(blocksPath(owner, viewer)),
  ]);
  const off = (typeof offV === 'object' && offV !== null ? offV : {}) as {
    people?: Record<string, unknown>;
    circles?: Record<string, unknown>;
  };
  const shared = mine.filter((cid) => theirs.includes(cid));
  const circles = await Promise.all(
    shared.map(async (cid): Promise<SharedCircle> => {
      const [ownerMarks, viewerMarks, metaName, places, ownTimes, ownPick] = await Promise.all([
        marksFor(store, owner, cid, nowMs),
        marksFor(store, viewer, cid, nowMs),
        store.read(`waybi/circles/${cid}/meta/name`),
        readPlaces(store, owner, cid),
        store.read(timesPath(owner, cid)),
        store.read(picksPath(owner, cid)),
      ]);
      return {
        cid,
        name: typeof metaName === 'string' ? metaName : 'this circle',
        owner: ownerMarks,
        viewer: viewerMarks,
        places,
        stretches: readStretches(ownTimes, ownPick),
        sharesDay: off.circles?.[cid] !== true,
      };
    }),
  );
  return {
    circles,
    consent: {
      startDay: dayOf(startV),
      offForViewer: off.people?.[viewer] === true,
      yesDay: dayOf(yesV),
    },
    blocks: readBlocks(blocksV),
  };
}

/** Whether the viewer may have any copy now: day sharing on for them and no block in force. */
export function mayHaveCopies(facts: ViewerFacts): boolean {
  if (facts.consent.offForViewer || facts.consent.startDay === null) return false;
  if (facts.blocks.some((b) => b.toMs === null)) return false;
  const byYes = facts.consent.yesDay !== null;
  return facts.circles.some((c) => c.sharesDay || byYes);
}

/** Writes (or removes) one viewer's copies of the given days of the owner's. */
async function writeCopies(
  store: ShareStore,
  owner: string,
  viewer: string,
  days: Array<[string, StoredDay]>,
  facts: ViewerFacts,
): Promise<number> {
  let written = 0;
  for (const [key, day] of days) {
    const copy = viewerDay(day, key, facts);
    await store.write(`${copyPath(owner, viewer)}/days/${key}`, copy);
    if (copy) written += 1;
  }
  return written;
}

/** After the owner's days changed: every viewer's copy of those days, written again. */
/**
 * One upload's run reads each path once: every viewer's facts need the owner's records, places and circles again, and
 * each read is downloaded (the database bill Nova had cut on Dec 29). A write drops what it touches.
 */
export function readOnce(store: ShareStore): ShareStore {
  const memo = new Map<string, Promise<unknown>>();
  return {
    ...store,
    read: (path) => {
      let got = memo.get(path);
      if (!got) {
        got = store.read(path);
        memo.set(path, got);
      }
      return got.then((v) => (v === null || typeof v !== 'object' ? v : structuredClone(v)));
    },
    write: async (path, value) => {
      for (const key of [...memo.keys()])
        if (key === path || key.startsWith(`${path}/`) || path.startsWith(`${key}/`)) memo.delete(key);
      return store.write(path, value);
    },
  };
}

export async function shareDays(
  store: ShareStore,
  owner: string,
  days: Array<[string, StoredDay]>,
): Promise<{ viewers: number; copies: number }> {
  if (days.length === 0) return { viewers: 0, copies: 0 };
  store = readOnce(store);
  // No first yes: nobody has a copy, and the run reads nothing more.
  if (dayOf(await store.read(`waybi/historyStart/${owner}`)) === null) return { viewers: 0, copies: 0 };
  let copies = 0;
  const viewers = await viewersOf(store, owner);
  for (const viewer of viewers) {
    const facts = await readFacts(store, owner, viewer);
    if (!mayHaveCopies(facts)) continue;
    copies += await writeCopies(store, owner, viewer, days, facts);
  }
  return { viewers: viewers.length, copies };
}

/**
 * When what one viewer may see of the owner changed (a yes, turning sharing off, a block, leaving or joining a circle):
 * all of their copies removed, then written again from the owner's kept days if they may still have any.
 */
export async function refreshPair(store: ShareStore, owner: string, viewer: string): Promise<number> {
  if (owner === viewer) return 0;
  const facts = await readFacts(store, owner, viewer);
  await store.write(copyPath(owner, viewer), null);
  if (!mayHaveCopies(facts)) return 0;
  const keys = (await store.keys(`waybi/history/${owner}/days`)).filter((k) => {
    const from = [facts.consent.startDay, facts.consent.yesDay].filter((d): d is string => d !== null).sort()[0];
    return DAY.test(k) && from !== undefined && k >= from;
  });
  const days: Array<[string, StoredDay]> = [];
  for (const key of keys) {
    const day = (await store.read(`waybi/history/${owner}/days/${key}`)) as StoredDay | null;
    if (day && Array.isArray(day.entries) && typeof day.zone === 'string') days.push([key, day]);
  }
  return writeCopies(store, owner, viewer, days, facts);
}

/** Both directions between two people, for a change that touches both (one joined or left a circle the other is in). */
export async function refreshBoth(store: ShareStore, a: string, b: string): Promise<void> {
  await refreshPair(store, a, b);
  await refreshPair(store, b, a);
}

/** Copies older than the kept days, and level and block records older than 31 days, removed. */
export async function removeOldShared(
  store: ShareStore,
  owner: string,
  oldestKeptDay: string,
  nowMs: number,
): Promise<number> {
  let removed = 0;
  for (const viewer of await store.keys(`waybi/historyShared/${owner}`))
    for (const key of await store.keys(`${copyPath(owner, viewer)}/days`))
      if (key < oldestKeptDay) {
        await store.write(`${copyPath(owner, viewer)}/days/${key}`, null);
        removed += 1;
      }
  // A record keeps its last mark before the cutoff: it says what the level was when the oldest kept day began.
  const cutoff = nowMs - (HISTORY_DAYS_KEPT + 1) * 86_400_000;
  for (const cid of await store.keys(`waybi/historyTimes/${owner}`)) {
    const atKeys = (await store.keys(timesPath(owner, cid))).map(Number).filter(Number.isFinite).sort((x, y) => x - y);
    const old = atKeys.filter((t) => t < cutoff);
    for (const t of old.slice(0, -1)) {
      await store.write(`${timesPath(owner, cid)}/${t}`, null);
      removed += 1;
    }
    // A kept stretch goes once it has ended before the cutoff.
    const times = (await store.read(timesPath(owner, cid))) as Record<string, unknown> | null;
    for (const [k, v] of Object.entries(times ?? {}))
      if (k.startsWith(STRETCH_KEY) && (num((v as Record<string, unknown> | null)?.stretchTo) ?? 0) < cutoff) {
        await store.write(`${timesPath(owner, cid)}/${k}`, null);
        removed += 1;
      }
  }
  // The phone's newest stretch in each circle goes too once it reached the server before the cutoff.
  for (const cid of await store.keys(`waybi/historyPicks/${owner}`)) {
    const v = (await store.read(picksPath(owner, cid))) as Record<string, unknown> | null;
    if ((num(v?.sentAt) ?? 0) < cutoff) {
      await store.write(picksPath(owner, cid), null);
      removed += 1;
    }
  }
  for (const person of await store.keys(`waybi/historyBlocks/${owner}`)) {
    const spans = readBlocks(await store.read(blocksPath(owner, person)));
    if (spans.length > 0 && spans.every((s) => s.toMs !== null && s.toMs < cutoff)) {
      await store.write(blocksPath(owner, person), null);
      removed += 1;
    }
  }
  return removed;
}
