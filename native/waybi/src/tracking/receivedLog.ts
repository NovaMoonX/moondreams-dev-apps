// What this phone received from other people, for the tracking run log (owner, Dec 22): each Live record and each
// On the map spot that reached the map, with when it arrived, the spot's own time (so the delay shows), accuracy, the
// level and whether Live was slowed. Debug viewers only, and only while the map is open, since that is where the app
// listens. Spots are rounded as in the run log's own points (3 decimals, about 100 meters). Pure apart from the
// store at the bottom, so scripts/checkTrackingRun.mjs runs it.
import type { SharingLevel } from '../data/sharing';

export type ReceivedKind = 'live' | 'spot';

export type ReceivedEntry = {
  /** When it arrived, in the server's time (the phone's clock corrected by the database's offset). */
  arrivedMs: number;
  from: string;
  name: string | null;
  kind: ReceivedKind;
  level: SharingLevel | null;
  /** When the sender's phone took the spot, and when the server stored it. */
  spotAtMs: number | null;
  serverAtMs: number | null;
  accuracyM: number | null;
  lat: number | null;
  lon: number | null;
  moving: boolean | null;
  pause: string | null;
};

/** The newest entries kept on the phone; older ones drop off first. */
export const MAX_RECEIVED = 3000;

const round = (x: number) => Math.round(x * 1000) / 1000;

/** One entry, from what the map read. `key` tells a new update from the same one read again. */
export function receivedEntry(input: {
  arrivedMs: number;
  from: string;
  name: string | null;
  kind: ReceivedKind;
  level: SharingLevel | null;
  spot: { lat: number; lon: number; accuracyM: number; atMs: number; updatedAt: number | null } | null;
  moving?: boolean | null;
  pause?: string | null;
  updatedAt?: number | null;
}): { key: string; entry: ReceivedEntry } {
  const { spot } = input;
  const serverAtMs = spot?.updatedAt ?? input.updatedAt ?? null;
  const entry: ReceivedEntry = {
    arrivedMs: input.arrivedMs,
    from: input.from,
    name: input.name,
    kind: input.kind,
    level: input.level,
    spotAtMs: spot?.atMs ?? null,
    serverAtMs,
    accuracyM: spot ? Math.round(spot.accuracyM) : null,
    lat: spot ? round(spot.lat) : null,
    lon: spot ? round(spot.lon) : null,
    moving: input.moving ?? null,
    pause: input.pause ?? null,
  };
  const key = [input.kind, input.from, entry.spotAtMs, serverAtMs, entry.pause, entry.moving].join('|');
  return { key, entry };
}

const median = (xs: number[]) => {
  if (xs.length === 0) return null;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

/** The export's `received` part: every entry in time order, and per person and kind a count and the delays. */
export function buildReceivedExport(entries: ReceivedEntry[]) {
  const iso = (ms: number | null) => (ms == null ? null : new Date(ms).toISOString());
  const rows = [...entries].sort((a, b) => a.arrivedMs - b.arrivedMs);
  const groups = new Map<string, ReceivedEntry[]>();
  for (const row of rows) {
    const id = `${row.from}|${row.kind}`;
    groups.set(id, [...(groups.get(id) ?? []), row]);
  }
  return {
    note: 'What this phone received while its map was open. delayMs is arrival minus when the sender took the spot.',
    people: [...groups.values()].map((list) => {
      const delays = list.flatMap((r) => (r.spotAtMs === null ? [] : [r.arrivedMs - r.spotAtMs]));
      const gaps = list.slice(1).map((r, i) => r.arrivedMs - list[i].arrivedMs);
      return {
        from: list[0].from,
        name: list[0].name,
        kind: list[0].kind,
        count: list.length,
        first: iso(list[0].arrivedMs),
        last: iso(list[list.length - 1].arrivedMs),
        medianDelayMs: median(delays),
        maxDelayMs: delays.length === 0 ? null : Math.max(...delays),
        medianGapMs: median(gaps),
        slowed: list.filter((r) => r.pause === 'battery' || r.pause === 'saver').length,
      };
    }),
    entries: rows.map((r) => ({
      arrived: iso(r.arrivedMs),
      arrivedMs: r.arrivedMs,
      from: r.from,
      name: r.name,
      kind: r.kind,
      level: r.level,
      spotAt: iso(r.spotAtMs),
      delayMs: r.spotAtMs === null ? null : r.arrivedMs - r.spotAtMs,
      serverDelayMs: r.serverAtMs === null || r.spotAtMs === null ? null : r.serverAtMs - r.spotAtMs,
      accuracyM: r.accuracyM,
      lat: r.lat,
      lon: r.lon,
      moving: r.moving,
      pause: r.pause,
    })),
  };
}
