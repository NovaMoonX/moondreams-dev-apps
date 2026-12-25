// How far off a phone's clock is, so day history goes by the server's time (#1842, #1841; owner, Dec 25: "Okay,
// yeah, that's fine. Go ahead."). Each upload batch also writes `waybi/clock/{uid}/{newest point key}` with the oldest
// point key in the batch (`fromMs`), the phone's clock at the write (`sentAtMs`) and the server's (`updatedAt`); only
// the owner writes and reads it, and the
// history function reads it as the server. The difference is how far off the phone was for the points in that batch:
// up to a few seconds too big from network delay, never too small. Pure, so scripts/checks/waybiHistoryDays.ts runs it.

/**
 * One upload batch: the oldest and newest point keys it carried (phone time; a batch is every point not yet sent, so
 * it holds each key between the two) and how far behind the server the phone was when it sent them.
 */
export type ClockMark = { fromMs: number; throughMs: number; offsetMs: number };

/** Network delay and small corrections: offsets this close count as the same clock. */
export const CLOCK_SAME_MS = 60_000;
/** When a point's clock can't be told, every break near it is widened by at least this, on both sides. */
export const CLOCK_DOUBT_MIN_MS = 5 * 60_000;
/** Marks are kept as long as the days they date. */
export const CLOCK_KEPT_MS = 31 * 86_400_000;
/** An offset past this is a broken record, not a clock: it's ignored. */
const CLOCK_MAX_MS = 7 * 86_400_000;

/** The marks as stored, oldest first; anything unreadable is left out. */
export function readClockMarks(value: unknown): ClockMark[] {
  if (!value || typeof value !== 'object') return [];
  const out: ClockMark[] = [];
  for (const [key, mark] of Object.entries(value as Record<string, unknown>)) {
    const throughMs = Number(key);
    const m = mark as { fromMs?: unknown; sentAtMs?: unknown; updatedAt?: unknown } | null;
    if (!Number.isFinite(throughMs) || typeof m?.sentAtMs !== 'number' || typeof m?.updatedAt !== 'number') continue;
    const offsetMs = m.updatedAt - m.sentAtMs;
    if (Math.abs(offsetMs) > CLOCK_MAX_MS) continue;
    const fromMs = typeof m.fromMs === 'number' && m.fromMs <= throughMs ? m.fromMs : throughMs;
    out.push({ fromMs, throughMs, offsetMs });
  }
  return out.sort((a, b) => a.throughMs - b.throughMs);
}

/** What the server knows of a point's time: its offset, or null, and how unsure that is. */
export type PointClock = { offsetMs: number | null; doubtMs: number };

/**
 * A point keyed `atMs` by the phone went up in the batch whose key range holds it, and that batch's offset dates it.
 * Ranges only overlap when the phone's clock went back further than the time since (#1841): a point inside two
 * batches with different offsets could be either, so the spread is the doubt and the batch with the earliest keys is used.
 * A point no batch covers (an older app, or a batch not marked yet) has no offset and the least doubt is used.
 */
export function pointClock(marks: ReadonlyArray<ClockMark>, atMs: number): PointClock {
  const covering = marks.filter((m) => m.fromMs <= atMs && atMs <= m.throughMs);
  if (covering.length === 0) return { offsetMs: null, doubtMs: CLOCK_DOUBT_MIN_MS };
  const offsets = covering.map((m) => m.offsetMs);
  const spread = Math.max(...offsets) - Math.min(...offsets);
  return {
    offsetMs: covering[0].offsetMs,
    doubtMs: spread > CLOCK_SAME_MS ? Math.max(spread, CLOCK_DOUBT_MIN_MS) : 0,
  };
}

/** The largest offset either way, so a day's points can be read from keys that far outside its server-time bounds. */
export function widestOffsetMs(marks: ReadonlyArray<ClockMark>): number {
  return marks.reduce((most, m) => Math.max(most, Math.abs(m.offsetMs)), 0);
}

/**
 * The offset of the batch sent last, for a break end the phone worked out from its own clock, or null with no mark.
 * Last by the server's time of its newest point, since keys go back when the phone's clock does.
 */
export function latestOffsetMs(marks: ReadonlyArray<ClockMark>): number | null {
  let best: ClockMark | null = null;
  for (const m of marks) if (best === null || m.throughMs + m.offsetMs > best.throughMs + best.offsetMs) best = m;
  return best === null ? null : best.offsetMs;
}

/**
 * Points moved to the server's time, and the most doubt among them. Only offsets past a minute move a point, so a
 * phone whose clock is right keeps its points exactly as it kept them. Order is kept by the new times.
 */
export function toServerTime<T>(
  marks: ReadonlyArray<ClockMark>,
  points: ReadonlyArray<[number, T]>,
): { points: Array<[number, T]>; doubtMs: number } {
  let doubtMs = 0;
  const out = points.map(([at, p]): [number, T] => {
    const c = pointClock(marks, at);
    doubtMs = Math.max(doubtMs, c.doubtMs);
    const shift = c.offsetMs !== null && Math.abs(c.offsetMs) > CLOCK_SAME_MS ? c.offsetMs : 0;
    return [at + shift, p];
  });
  out.sort((a, b) => a[0] - b[0]);
  return { points: out, doubtMs };
}

/** Breaks made wider by `doubtMs` on both sides, so a point dated a little wrong can't land just outside one. */
export function widenBreaks(
  breaks: ReadonlyArray<readonly [number, number]>,
  doubtMs: number,
): Array<[number, number]> {
  return breaks.map(([a, b]) => [a - doubtMs, b + doubtMs]);
}
