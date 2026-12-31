import assert from 'node:assert/strict';

import {
  dayBounds,
  dayKey,
  nextDayKey,
  removeOldWork,
  replacesDay,
  replacesWork,
  SETTLE_MS,
  toKept,
  updateHistory,
  WHOLE_AGAIN_MS,
  zoneOrDefault,
  type HistoryStore,
  type HistoryWork,
  type RawPoint,
  type StoredDay,
  WORK_VERSION,
} from '../../functions/src/apps/waybi/historyDays.ts';
import { GAP_MS, readDay } from '../../functions/src/apps/waybi/dayHistory.ts';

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

/** What comes back from the Realtime Database: nulls and empty lists are never stored. */
const asStored = (value: unknown): unknown => {
  if (typeof value !== 'object' || value === null) return value;
  const kept = Object.entries(value)
    .map(([k, v]) => [k, asStored(v)] as const)
    .filter(([, v]) => v !== null && v !== undefined);
  if (kept.length === 0) return null;
  return Array.isArray(value)
    ? kept.map(([, v]) => v)
    : Object.fromEntries(kept);
};

function memory(zone: string | null) {
  let work: unknown = null;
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
      if (replacesDay(days.get(key) ?? null, day)) days.set(key, day);
    },
    dayKeysBefore: async (_u, before) =>
      [...days.keys()].filter((k) => k < before).sort(),
    removeDay: async (_u, key) => {
      days.delete(key);
    },
    readWork: async () => work,
    writeWork: async (_u, next) => {
      if (replacesWork(work, next)) work = asStored(next);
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
    set cursor(next: number | null) {
      cursor = next;
    },
    get work() {
      return work as HistoryWork | null;
    },
    set work(next: HistoryWork | null) {
      work = next;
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

await check('a rough first spot after a gap is no stop of its own', () => {
  const kept = toKept([
    [1, { ...HOME, reason: 'HEARTBEAT', accuracyM: 20 }],
    [2, { ...WORK, reason: 'START', accuracyM: 900 }],
    [3, { ...WORK, reason: 'START', accuracyM: 15 }],
    [4, { ...WORK, reason: 'HEARTBEAT' }],
  ]);
  assert.deepEqual(
    kept.map((p) => p.atMs),
    [1, 3, 4],
  );
});

// Reading only the points an upload needs (Dec 29: every upload downloaded the whole day so far, 5.8 MB late in a long
// drive). Each check holds the stored days to what the whole day's points give, the way every upload worked before.

type Row = [number, RawPoint];

/** The day `key` worked out whole from every point there is now. */
const whole = (
  db: ReturnType<typeof memory>,
  key: string,
  now: number,
): StoredDay => {
  const [start, end] = dayBounds(key, NY);
  const raw = [...db.points.entries()]
    .filter(([at]) => at >= start - GAP_MS && at < end)
    .sort((a, b) => a[0] - b[0]);
  return {
    zone: NY,
    entries: readDay(toKept(raw), start, end, now),
    computedAt: now,
    throughKey: raw.at(-1)?.[0] ?? -1,
  };
};

/** The same made-up numbers every run, so a failure can be run again. */
const dice = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

/**
 * Points in the order a phone keeps them, from `from` to `to`: heartbeats while still; trips of MOVING points every
 * `stepMs`; a STOP dated back to the arrival, kept after the MOVING points that follow it, or a trip point kept again
 * as the stop; short stops, silences of over 30 minutes and rough points.
 */
function keptBy(
  roll: () => number,
  from: number,
  to: number,
  stepMs: number,
): Array<{ keptAt: number; row: Row }> {
  const out: Array<{ keptAt: number; row: Row }> = [];
  let place = { ...HOME };
  const jitter = () => ({
    lat: place.lat + (roll() - 0.5) * 2e-4,
    lon: place.lon + (roll() - 0.5) * 2e-4,
  });
  const keep = (at: number, reason: string, keptAt = at) =>
    out.push({
      keptAt,
      row: [
        Math.round(at),
        {
          ...jitter(),
          reason,
          accuracyM: roll() < 0.05 ? 400 : 5 + roll() * 40,
        },
      ],
    });
  let t = from;
  keep(t, 'START');
  while (t < to) {
    // Still for a minute (a light) up to three hours.
    const stillFor = roll() < 0.4 ? (1 + roll() * 4) * MIN : roll() * 3 * HOUR;
    for (let h = t + 15 * MIN; h < t + stillFor; h += 15 * MIN)
      keep(h, 'HEARTBEAT');
    t += stillFor;
    if (roll() < 0.15) t += (31 + roll() * 120) * MIN;
    const drive = (2 + roll() * 50) * MIN;
    const north = (roll() - 0.5) * 2e-4;
    for (const end = t + drive; t < end; t += stepMs) {
      place = { lat: place.lat + (north * stepMs) / 1000, lon: place.lon };
      keep(t, 'MOVING');
    }
    const arrived = roll() < 0.5 ? t - stepMs : t;
    for (let i = 1; i <= 3; i += 1) keep(arrived + i * 55_000, 'MOVING');
    keep(arrived, 'STOP', arrived + 3 * MIN);
    t = arrived + 3 * MIN + 1;
  }
  return out.filter(({ keptAt }) => keptAt < to);
}

/** Uploads those points as the phone does: batches in time order, some lost for a while, some sent twice. */
async function uploadAll(
  db: ReturnType<typeof memory>,
  roll: () => number,
  kept: Array<{ keptAt: number; row: Row }>,
  each: (now: number, days: string[], carriedOn: boolean) => void,
) {
  const queue = [...kept].sort((a, b) => a.keptAt - b.keptAt);
  let waiting: Row[] = [];
  let newestSent = -1;
  let now = queue[0].keptAt;
  while (queue.length > 0 || waiting.length > 0) {
    now += roll() < 0.05 ? 90 * MIN * roll() : (0.5 + roll() * 6) * MIN;
    if (queue.length > 0) now = Math.max(now, queue[0].keptAt);
    now = Math.ceil(now);
    while (queue.length > 0 && queue[0].keptAt <= now)
      waiting.push(queue.shift()!.row);
    waiting.sort((a, b) => a[0] - b[0]);
    const batch = waiting.slice(0, 500);
    // The answer was lost: the same batch goes up again with the next one.
    waiting = roll() < 0.1 && queue.length > 0 ? waiting : waiting.slice(500);
    for (const [at, row] of batch) db.points.set(at, row);
    const newest = batch.at(-1)?.[0] ?? -1;
    // A batch older than what the phone already sent leaves the latest spot alone, so nothing runs for it yet.
    if (newest < newestSent || batch.length === 0) continue;
    newestSent = newest;
    const run = await updateHistory(db.store, 'kai', now, newest);
    each(now, run.days, run.carriedOn);
  }
  return now;
}

await check(
  'reading only the new points gives the same days as reading them whole, upload by upload',
  async () => {
    let carried = 0;
    let uploads = 0;
    for (let seed = 1; seed <= 24; seed += 1) {
      const roll = dice(seed * 7919);
      const db = memory(NY);
      const from = Date.UTC(2026, 11, 22, 5) + roll() * DAY;
      const kept = keptBy(
        roll,
        from,
        from + 40 * HOUR,
        seed % 3 === 0 ? 5_000 : 30_000,
      );
      await uploadAll(db, roll, kept, (now, days, carriedOn) => {
        uploads += 1;
        if (carriedOn) carried += 1;
        for (const key of days)
          assert.deepEqual(
            db.days.get(key),
            whole(db, key, now),
            `seed ${seed}, ${key}`,
          );
      });
      const [first, last] = [...db.days.keys()]
        .sort()
        .filter((_, i, a) => i === 0 || i === a.length - 1);
      for (let key = first; key <= last; key = nextDayKey(key))
        assert.ok(db.days.has(key), `seed ${seed}: ${key} is missing`);
    }
    assert.ok(
      carried > uploads * 0.6,
      `only ${carried} of ${uploads} uploads carried on`,
    );
  },
);

/** Live on a drive from 7 AM: a point every second, uploaded every 50 seconds. Returns the points each upload read. */
async function liveDrive(
  db: ReturnType<typeof memory>,
  midnight: number,
  hours: number,
) {
  const roll = dice(11);
  const reads: Array<{ points: number; carriedOn: boolean; now: number }> = [];
  for (let t = midnight; t < midnight + 7 * HOUR; t += 15 * MIN)
    db.add(t, HOME, 'HEARTBEAT');
  const start = midnight + 7 * HOUR;
  for (let sent = start; sent < start + hours * HOUR; sent += 50_000) {
    for (let t = sent; t < sent + 50_000; t += 1000) {
      const lat = HOME.lat + ((t - start) / 1000) * 2.2e-4 + roll() * 1e-5;
      db.add(t, { lat, lon: HOME.lon }, 'MOVING');
    }
    const now = sent + 50_000;
    const run = await updateHistory(db.store, 'kai', now, now - 1000);
    reads.push({ points: run.pointsRead, carriedOn: run.carriedOn, now });
  }
  return reads;
}

await check('an ordinary upload never reads the whole day again', async () => {
  const db = memory(NY);
  const midnight = Date.UTC(2026, 11, 22, 5);
  const hours = 5;
  const reads = await liveDrive(db, midnight, hours);
  const ordinary = reads.filter((r) => r.carriedOn);
  // The last 10 minutes at a point a second, the new batch, and the look for anything new.
  const most = SETTLE_MS / 1000 + 50 + 1;
  const largest = Math.max(...ordinary.map((r) => r.points));
  assert.ok(
    largest <= most,
    `an upload read ${largest} points, more than ${most}`,
  );
  // The day is read whole when it starts and once every two hours, never more.
  const wholes = reads.length - ordinary.length;
  assert.ok(
    wholes <= 1 + (hours * HOUR) / WHOLE_AGAIN_MS,
    `${wholes} uploads read the whole day`,
  );
  const key = dayKey(midnight, NY);
  assert.deepEqual(db.days.get(key), whole(db, key, reads.at(-1)!.now));
});

await check(
  'points from hours ago that a second phone sends are worked in at once, or within two hours',
  async () => {
    const midnight = Date.UTC(2026, 11, 22, 5);
    const key = dayKey(midnight, NY);
    const lunch = midnight + 9 * HOUR;
    const late = (db: ReturnType<typeof memory>) => {
      for (let t = lunch; t < lunch + 40 * MIN; t += 5 * MIN)
        db.add(t + 7, WORK, 'STOP');
    };
    // Its newest point is old too, so its latest spot says the batch is late.
    const said = memory(NY);
    const now = (await liveDrive(said, midnight, 3)).at(-1)!.now;
    late(said);
    said.add(now + MIN, HOME, 'MOVING');
    const run = await updateHistory(
      said.store,
      'kai',
      now + MIN,
      lunch + 35 * MIN,
    );
    assert.equal(run.carriedOn, false);
    assert.deepEqual(said.days.get(key), whole(said, key, now + MIN));
    // The same batch with nothing newer beside it runs first and works nothing out; the next upload has to find it.
    const alone = memory(NY);
    await liveDrive(alone, midnight, 3);
    late(alone);
    const none = await updateHistory(
      alone.store,
      'kai',
      now + 1,
      lunch + 35 * MIN,
    );
    assert.deepEqual(none.days, []);
    alone.add(now + MIN, HOME, 'MOVING');
    await updateHistory(alone.store, 'kai', now + MIN, now + MIN);
    assert.deepEqual(alone.days.get(key), whole(alone, key, now + MIN));
    // Nothing says so: the next whole read finds them, and the end of the day always does.
    const silent = memory(NY);
    await liveDrive(silent, midnight, 3);
    late(silent);
    const wholeAt = silent.work!.wholeAtMs;
    silent.add(wholeAt + WHOLE_AGAIN_MS, HOME, 'HEARTBEAT');
    await updateHistory(
      silent.store,
      'kai',
      wholeAt + WHOLE_AGAIN_MS,
      wholeAt + WHOLE_AGAIN_MS,
    );
    assert.deepEqual(
      silent.days.get(key),
      whole(silent, key, wholeAt + WHOLE_AGAIN_MS),
    );
    const ended = memory(NY);
    await liveDrive(ended, midnight, 3);
    late(ended);
    const next = midnight + DAY + HOUR;
    ended.add(next, HOME, 'HEARTBEAT');
    await updateHistory(ended.store, 'kai', next, next);
    assert.deepEqual(ended.days.get(key), whole(ended, key, next));
  },
);

await check(
  "a kept walk that can't be trusted is never carried on",
  async () => {
    const midnight = Date.UTC(2026, 11, 22, 5);
    const key = dayKey(midnight, NY);
    const spoil: Array<[string, (db: ReturnType<typeof memory>) => void]> = [
      ['gone', (db) => (db.work = null)],
      ['not a walk', (db) => (db.work = 'nonsense' as never)],
      ['older code', (db) => (db.work = { ...db.work!, version: 0 })],
      ['another zone', (db) => (db.work = { ...db.work!, zone: 'UTC' })],
      ['another day', (db) => (db.work = { ...db.work!, day: '2026-12-21' })],
      ['the cursor dropped (a new time zone)', (db) => (db.cursor = null)],
    ];
    for (const [why, change] of spoil) {
      const db = memory(NY);
      workday(db, midnight);
      const now = midnight + 17 * HOUR;
      await updateHistory(db.store, 'kai', now, now);
      db.add(now + MIN, WORK, 'HEARTBEAT');
      change(db);
      const run = await updateHistory(db.store, 'kai', now + MIN, now + MIN);
      assert.equal(run.carriedOn, false, why);
      assert.deepEqual(db.days.get(key), whole(db, key, now + MIN), why);
    }
  },
);

await check(
  'a point from a clock ahead leaves the real ones to be read',
  async () => {
    const db = memory(NY);
    const midnight = Date.UTC(2026, 11, 22, 5);
    workday(db, midnight);
    const now = midnight + 12 * HOUR;
    for (const at of [...db.points.keys()]) if (at > now) db.points.delete(at);
    db.add(now + 6 * HOUR, HOME, 'HEARTBEAT');
    await updateHistory(db.store, 'kai', now, now + 6 * HOUR);
    assert.ok(db.work!.throughMs <= now - SETTLE_MS);
  },
);

await check(
  'a run that started earlier never undoes what a later one worked out',
  async () => {
    const midnight = Date.UTC(2026, 11, 22, 5);
    const key = dayKey(midnight, NY);
    /** Runs `slow` up to its first write of `on`, then `fast` whole, then lets `slow` finish. */
    const overlap = async (
      db: ReturnType<typeof memory>,
      on: 'writeDay' | 'writeWork',
      slow: (store: HistoryStore) => Promise<unknown>,
      fast: () => Promise<unknown>,
    ) => {
      let open = () => {};
      let reached = () => {};
      const gate = new Promise<void>((done) => (open = done));
      const atGate = new Promise<void>((done) => (reached = done));
      const held: HistoryStore = {
        ...db.store,
        [on]: async (...args: never[]) => {
          reached();
          await gate;
          return (db.store[on] as (...a: never[]) => Promise<void>)(...args);
        },
      };
      const running = slow(held);
      await atGate;
      await fast();
      open();
      await running;
    };
    // One starts just before midnight; one just after closes the day, with a late point the first never saw.
    const db = memory(NY);
    const last = midnight + DAY - MIN;
    for (let t = midnight; t <= last - 15 * MIN; t += 15 * MIN)
      db.add(t, HOME, 'HEARTBEAT');
    await updateHistory(db.store, 'kai', last - 10 * MIN, last - 10 * MIN);
    db.add(last, HOME, 'HEARTBEAT');
    const after = midnight + DAY + 2 * MIN;
    await overlap(
      db,
      'writeDay',
      (store) => updateHistory(store, 'kai', last, last),
      async () => {
        db.add(midnight + 9 * HOUR + 7, WORK, 'STOP');
        db.add(after, HOME, 'HEARTBEAT');
        await updateHistory(db.store, 'kai', after, after);
      },
    );
    assert.deepEqual(db.days.get(key), whole(db, key, after));
    // A batch that says it is late, while an ordinary run is about to keep its walk.
    const late = memory(NY);
    const now = (await liveDrive(late, midnight, 3)).at(-1)!.now;
    late.add(now, HOME, 'MOVING');
    await overlap(
      late,
      'writeWork',
      (store) => updateHistory(store, 'kai', now, now),
      async () => {
        late.cursor = now;
        late.add(midnight + 8 * HOUR + 7, WORK, 'STOP');
        const at = midnight + 8 * HOUR + 7;
        await updateHistory(late.store, 'kai', now + 1, at);
      },
    );
    late.add(now + MIN, HOME, 'MOVING');
    await updateHistory(late.store, 'kai', now + MIN, now + MIN);
    assert.deepEqual(late.days.get(key), whole(late, key, now + MIN));
  },
);

await check('two runs at once keep the walk that knows more', () => {
  const walk = { done: [], open: null };
  const at = (over: Partial<HistoryWork>): HistoryWork => ({
    version: WORK_VERSION,
    zone: NY,
    day: '2026-12-22',
    throughMs: 100,
    wholeAtMs: 50,
    walk,
    ...over,
  });
  assert.equal(replacesWork(null, at({})), true);
  assert.equal(replacesWork(at({}), at({ throughMs: 99 })), false);
  assert.equal(replacesWork(at({}), at({ throughMs: 101 })), true);
  // The whole read may hold a late point the other run never saw.
  assert.equal(
    replacesWork(at({ wholeAtMs: 60 }), at({ throughMs: 900 })),
    false,
  );
  assert.equal(
    replacesWork(at({ throughMs: 900 }), at({ wholeAtMs: 60 })),
    true,
  );
  assert.equal(
    replacesWork(at({ day: '2026-12-23' }), at({ throughMs: 900 })),
    false,
  );
  assert.equal(replacesWork(at({ zone: 'UTC' }), at({})), true);
});

await check(
  'what working out a day left behind goes within days once a phone stops uploading',
  async () => {
    const now = Date.UTC(2026, 11, 22, 5);
    const kept = new Map<string, number | null>([
      ['today', now - HOUR],
      ['stopped', now - 3 * DAY],
      ['broken', null],
    ]);
    const removed = await removeOldWork(
      {
        owners: async () => [...kept.keys()],
        readThrough: async (uid) => kept.get(uid) ?? null,
        remove: async (uid) => {
          kept.delete(uid);
        },
      },
      now,
    );
    assert.equal(removed, 2);
    assert.deepEqual([...kept.keys()], ['today']);
    // Out of time isn't finished, so the job isn't counted as done.
    await assert.rejects(
      removeOldWork(
        {
          owners: async () => ['left'],
          readThrough: async () => null,
          remove: async () => {},
        },
        now,
        { deadlineMs: 1, clock: () => 1 },
      ),
      /out of time/,
    );
  },
);

console.log(`waybi history checks passed (${passed})`);
