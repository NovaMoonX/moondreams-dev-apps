import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  dayBounds,
  dayKey,
  updateHistory,
  zoneOrDefault,
  type HistoryStore,
  type RawPoint,
  type StoredDay,
} from '../../functions/src/apps/waybi/historyDays.ts';

// Waybi's day history on the server (#1607): days in the person's own time zone, the cursor, catching up and the
// 30 days kept, against an in-memory database on a fixed clock. Run: npm run check:waybi-history

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed += 1;
  console.log(`ok   ${name}`);
};

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NY = 'America/New_York';
const HOME = { lat: 40.7, lon: -74.0 };
const WORK = { lat: 40.75, lon: -73.98 };

function memory(zone: string | null) {
  const points = new Map<number, RawPoint>();
  const days = new Map<string, StoredDay>();
  let cursor: number | null = null;
  const reads: Array<[number, number]> = [];
  const store: HistoryStore = {
    readZone: async () => zone,
    readCursor: async () => cursor,
    writeCursor: async (_u, at) => {
      if (cursor === null || at > cursor) cursor = at;
    },
    firstPointAfter: async (_u, after) => {
      const keys = [...points.keys()]
        .filter((k) => k > after)
        .sort((a, b) => a - b);
      return keys[0] ?? null;
    },
    pointsBetween: async (_u, from, to) => {
      reads.push([from, to]);
      return [...points.entries()]
        .filter(([k]) => k >= from && k <= to)
        .sort((a, b) => a[0] - b[0]);
    },
    writeDay: async (_u, key, day) => {
      const now = days.get(key);
      if (now && now.zone === day.zone && now.throughKey > day.throughKey)
        return;
      days.set(key, day);
    },
    dayKeysBefore: async (_u, before) =>
      [...days.keys()].filter((k) => k < before).sort(),
    removeDay: async (_u, key) => {
      days.delete(key);
    },
  };
  return {
    store,
    points,
    days,
    reads,
    get cursor() {
      return cursor;
    },
    add: (at: number, place: { lat: number; lon: number }, reason: string) =>
      points.set(at, { ...place, reason }),
  };
}

/** A still morning at home, a 20-minute drive and an afternoon at work, on the local day starting `midnight`. */
function workday(db: ReturnType<typeof memory>, midnight: number) {
  for (let t = midnight; t < midnight + 8 * HOUR; t += 15 * MIN)
    db.add(t, HOME, 'HEARTBEAT');
  const leave = midnight + 8 * HOUR;
  for (let i = 0; i < 20; i += 1) {
    const f = (i + 1) / 21;
    db.add(
      leave + i * MIN,
      {
        lat: HOME.lat + (WORK.lat - HOME.lat) * f,
        lon: HOME.lon + (WORK.lon - HOME.lon) * f,
      },
      'MOVING',
    );
  }
  db.add(leave + 20 * MIN, WORK, 'STOP');
  for (let t = leave + 35 * MIN; t < midnight + 17 * HOUR; t += 15 * MIN)
    db.add(t, WORK, 'HEARTBEAT');
}

await check(
  'the app copy and the server copy of the day rule are the same',
  () => {
    const app = readFileSync('native/waybi/src/history/dayHistory.ts', 'utf8');
    const server = readFileSync(
      'functions/src/apps/waybi/dayHistory.ts',
      'utf8',
    );
    const body = server.slice(server.indexOf('// ----\n') + '// ----\n'.length);
    assert.equal(
      body,
      app,
      'paste native/waybi/src/history/dayHistory.ts into the functions copy, below its header',
    );
  },
);

await check(
  "days follow the person's own midnight, also across a DST change",
  () => {
    // Dec 22 in New York starts at 05:00 UTC; Mar 8 2026 is 23 hours long there.
    assert.equal(dayKey(Date.UTC(2026, 11, 22, 4, 59), NY), '2026-12-21');
    assert.equal(dayKey(Date.UTC(2026, 11, 22, 5, 0), NY), '2026-12-22');
    assert.deepEqual(dayBounds('2026-12-22', NY), [
      Date.UTC(2026, 11, 22, 5),
      Date.UTC(2026, 11, 23, 5),
    ]);
    const [s, e] = dayBounds('2026-03-08', NY);
    assert.equal(e - s, 23 * HOUR);
    // Zones whose DST change is at midnight itself: the day starts at 01:00 local.
    for (const [zone, key] of [
      ['America/Santiago', '2026-09-06'],
      ['America/Havana', '2026-03-08'],
    ] as const) {
      const [start, end] = dayBounds(key, zone);
      assert.equal(dayKey(start, zone), key, zone);
      assert.notEqual(dayKey(start - 1, zone), key, zone);
      assert.equal(end - start, 23 * HOUR, zone);
      const [, prevEnd] = dayBounds(
        new Date(Date.parse(key) - DAY).toISOString().slice(0, 10),
        zone,
      );
      assert.equal(prevEnd, start, zone);
    }
    const [s2, e2] = dayBounds('2026-11-01', NY);
    assert.equal(e2 - s2, 25 * HOUR);
    assert.deepEqual(dayBounds('2026-12-22', 'Asia/Kolkata'), [
      Date.UTC(2026, 11, 21, 18, 30),
      Date.UTC(2026, 11, 22, 18, 30),
    ]);
  },
);

await check('a missing or unknown zone falls back to UTC', () => {
  assert.equal(zoneOrDefault(null), 'UTC');
  assert.equal(zoneOrDefault('Mars/Olympus'), 'UTC');
  assert.equal(zoneOrDefault(NY), NY);
});

await check(
  'an upload works out the day: home, the drive, work, here now',
  async () => {
    const db = memory(NY);
    const midnight = Date.UTC(2026, 11, 22, 5);
    workday(db, midnight);
    const now = midnight + 17 * HOUR;
    const run = await updateHistory(db.store, 'kai', now);
    assert.deepEqual(run.days, ['2026-12-22']);
    const day = db.days.get('2026-12-22')!;
    assert.equal(day.zone, NY);
    assert.deepEqual(
      day.entries.map((e) => e.kind),
      ['stop', 'trip', 'stop'],
    );
    const last = day.entries[2];
    assert.ok(
      last.kind === 'stop' && last.toMs === null,
      'still at work: here now',
    );
    assert.equal(db.cursor, Math.max(...db.points.keys()));
  },
);

await check('the next upload only works out days with new points', async () => {
  const db = memory(NY);
  const d1 = Date.UTC(2026, 11, 21, 5);
  workday(db, d1);
  workday(db, d1 + DAY);
  await updateHistory(db.store, 'kai', d1 + DAY + 17 * HOUR);
  assert.deepEqual([...db.days.keys()], ['2026-12-21', '2026-12-22']);
  db.add(d1 + DAY + 17 * HOUR + 15 * MIN, WORK, 'HEARTBEAT');
  const run = await updateHistory(
    db.store,
    'kai',
    d1 + DAY + 17 * HOUR + 16 * MIN,
  );
  assert.deepEqual(run.days, ['2026-12-22']);
});

await check(
  'the day before is read up to 30 minutes early, for where they were at midnight',
  async () => {
    const db = memory(NY);
    const midnight = Date.UTC(2026, 11, 22, 5);
    workday(db, midnight);
    await updateHistory(db.store, 'kai', midnight + 17 * HOUR);
    const [from, to] = db.reads[0];
    assert.equal(from, midnight - 30 * MIN);
    assert.equal(to, midnight + DAY - 1);
  },
);

await check(
  'after days offline, every day since is worked out, empty days included',
  async () => {
    const db = memory(NY);
    const d1 = Date.UTC(2026, 11, 18, 5);
    workday(db, d1);
    await updateHistory(db.store, 'kai', d1 + 17 * HOUR);
    workday(db, d1 + 3 * DAY);
    const run = await updateHistory(db.store, 'kai', d1 + 3 * DAY + 17 * HOUR);
    assert.deepEqual(run.days, [
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
      '2026-12-21',
    ]);
    // A day with no points at all reads as nothing known.
    assert.deepEqual(db.days.get('2026-12-19')!.entries, []);
    // The day the phone went quiet no longer ends "here now".
    const last = db.days.get('2026-12-18')!.entries.at(-1)!;
    assert.ok(!(last.kind === 'stop' && last.toMs === null));
  },
);

await check(
  'days older than 30 are removed, and points that old are not worked out again',
  async () => {
    const db = memory(NY);
    const old = Date.UTC(2026, 10, 1, 4);
    workday(db, old);
    const now = Date.UTC(2026, 11, 22, 22);
    const run = await updateHistory(db.store, 'kai', now);
    assert.equal(run.days[0], dayKey(now - 30 * DAY, NY));
    assert.equal(run.days.at(-1), '2026-12-22');
    db.days.set('2026-11-01', {
      zone: NY,
      entries: [],
      computedAt: 0,
      throughKey: 0,
    });
    db.days.set('1999-bad', {
      zone: NY,
      entries: [],
      computedAt: 0,
      throughKey: 0,
    });
    const again = await updateHistory(db.store, 'kai', now);
    assert.deepEqual(again.removed, ['1999-bad', '2026-11-01']);
    assert.ok(db.days.size <= 31);
  },
);

await check(
  'a point from a clock in the future is never chased past today',
  async () => {
    const db = memory(NY);
    const midnight = Date.UTC(2026, 11, 22, 5);
    db.add(midnight + 40 * DAY, HOME, 'HEARTBEAT');
    const run = await updateHistory(db.store, 'kai', midnight + 12 * HOUR);
    assert.deepEqual(run.days, []);
    assert.equal(db.cursor, null);
  },
);

await check(
  "points that aren't usable are skipped, not thrown on",
  async () => {
    const db = memory(NY);
    const midnight = Date.UTC(2026, 11, 22, 5);
    db.points.set(midnight + HOUR, {
      lat: 'x',
      lon: 1,
      reason: 'HEARTBEAT',
    } as RawPoint);
    db.points.set(midnight + 2 * HOUR, { ...HOME, reason: 'SOMETHING' });
    db.add(midnight + 3 * HOUR, HOME, 'HEARTBEAT');
    const run = await updateHistory(db.store, 'kai', midnight + 3 * HOUR + MIN);
    assert.deepEqual(run.days, ['2026-12-22']);
    assert.equal(db.days.get('2026-12-22')!.entries.length > 0, true);
  },
);

await check(
  'an older run never overwrites a day worked out from newer points',
  async () => {
    const db = memory(NY);
    const midnight = Date.UTC(2026, 11, 22, 5);
    workday(db, midnight);
    await updateHistory(db.store, 'kai', midnight + 17 * HOUR);
    const full = db.days.get('2026-12-22')!;
    await db.store.writeDay('kai', '2026-12-22', {
      zone: NY,
      entries: [],
      computedAt: 1,
      throughKey: midnight,
    });
    assert.equal(db.days.get('2026-12-22'), full);
    await db.store.writeCursor('kai', midnight);
    assert.equal(db.cursor, Math.max(...db.points.keys()));
  },
);

console.log(`waybi history checks passed (${passed})`);
