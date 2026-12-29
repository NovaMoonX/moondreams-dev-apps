import assert from 'node:assert/strict';

import type { BreakInterval } from '../../functions/src/apps/waybi/breakIntervals.ts';
import type { DayEntry } from '../../functions/src/apps/waybi/dayHistory.ts';
import {
  cutBreaks,
  dayBounds,
  dayKey,
  reshareAfterBreak,
  removeOldHistoryForAll,
  reshareFromStart,
  toKept,
  updateHistory,
  zoneOrDefault,
  type HistoryStore,
  type RawPoint,
  type StoredDay,
} from '../../functions/src/apps/waybi/historyDays.ts';
import {
  CLOCK_DOUBT_MIN_MS,
  latestOffsetMs,
  pointClock,
  readClockMarks,
  type ClockMark,
} from '../../functions/src/apps/waybi/phoneClock.ts';

// Waybi's day history on the server (#1607): days in the person's own time zone, the cursor, catching up and the
// 30 days kept, and the copy others read with every break cut out (owner, Dec 22), against an in-memory database on a
// fixed clock. Run: npm run check:waybi-history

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

/** `unmeasured`: an older app that writes no clock marks. Otherwise, with no marks added, the clock is right. */
function memory(zone: string | null, unmeasured = false) {
  const points = new Map<number, RawPoint>();
  const days = new Map<string, StoredDay>();
  const shared = new Map<string, StoredDay>();
  let breaks: BreakInterval[] = [];
  let cursor: number | null = null;
  // Said yes to sharing their day long ago, so the checks below share every day; the yes check sets its own.
  let shareStart: string | null = '2000-01-01';
  let clock: ClockMark[] = [];
  const reads: Array<[number, number]> = [];
  const store: HistoryStore = {
    readZone: async () => zone,
    readClock: async () =>
      clock.length > 0 || unmeasured
        ? structuredClone(clock)
        : [{ fromMs: 0, throughMs: Number.MAX_SAFE_INTEGER, offsetMs: 0 }],
    removeClockBefore: async (_u, before) => {
      clock = clock.filter((m) => m.throughMs >= before);
    },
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
    readStoredDay: async (_u, key) => structuredClone(days.get(key) ?? null),
    readBreaks: async () => structuredClone(breaks),
    removeBreak: async (_u, cid, start) => {
      breaks = breaks.filter((b) => !(b.cid === cid && b.startMs === start));
    },
    writeSharedDay: async (_u, key, day) => {
      const now = shared.get(key);
      if (now && now.zone === day.zone && now.throughKey > day.throughKey)
        return;
      shared.set(key, day);
    },
    sharedDayKeysBefore: async (_u, before) =>
      [...shared.keys()].filter((k) => k < before).sort(),
    removeSharedDay: async (_u, key) => {
      shared.delete(key);
    },
    readShareStart: async () => shareStart,
  };
  return {
    store,
    points,
    days,
    shared,
    get breaks() {
      return breaks;
    },
    set breaks(next: BreakInterval[]) {
      breaks = next;
    },
    set shareStart(next: string | null) {
      shareStart = next;
    },
    reads,
    get clock() {
      return clock;
    },
    /** An upload batch of the points keyed fromMs..throughMs, sent with the phone `offsetMs` behind the server. */
    mark: (fromMs: number, throughMs: number, offsetMs: number) => {
      clock.push({ fromMs, throughMs, offsetMs });
      clock.sort((a, b) => a.throughMs - b.throughMs);
    },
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

const kinds = (entries: DayEntry[]) =>
  entries.map((e) => `${e.kind} ${e.fromMs}-${e.toMs}`);

await check('a break inside a stop becomes time not known', () => {
  const stop: DayEntry = { kind: 'stop', ...HOME, fromMs: 0, toMs: 100 };
  assert.deepEqual(kinds(cutBreaks([stop], [[30, 60]], 1_000)), [
    'stop 0-30',
    'unknown 30-60',
    'stop 60-100',
  ]);
  // A break covering the whole day leaves nothing but time not known.
  assert.deepEqual(kinds(cutBreaks([stop], [[-5, 200]], 1_000)), [
    'unknown 0-100',
  ]);
  // No break: the day is unchanged.
  assert.deepEqual(cutBreaks([stop], [], 1_000), [stop]);
});

await check(
  'a trip cut by a break keeps its share of the distance, and only its last piece is ongoing',
  () => {
    const trip: DayEntry = {
      kind: 'trip',
      fromMs: 0,
      toMs: 100,
      distanceM: 1_000,
      ongoing: true,
    };
    const out = cutBreaks([trip], [[25, 50]], 1_000);
    assert.deepEqual(kinds(out), ['trip 0-25', 'unknown 25-50', 'trip 50-100']);
    assert.deepEqual(
      out.map((e) => (e.kind === 'trip' ? [e.distanceM, e.ongoing] : null)),
      [[250, false], null, [500, true]],
    );
  },
);

await check(
  'here now stays open after a break that ended, and ends at a break still running',
  () => {
    const here: DayEntry = { kind: 'stop', ...WORK, fromMs: 0, toMs: null };
    assert.deepEqual(kinds(cutBreaks([here], [[20, 40]], 100)), [
      'stop 0-20',
      'unknown 20-40',
      'stop 40-null',
    ]);
    assert.deepEqual(kinds(cutBreaks([here], [[20, 500]], 100)), [
      'stop 0-20',
      'unknown 20-100',
    ]);
  },
);

await check(
  'breaks from different circles are cut together, and touching gaps join',
  () => {
    const day: DayEntry[] = [
      { kind: 'stop', ...HOME, fromMs: 0, toMs: 50 },
      { kind: 'unknown', fromMs: 50, toMs: 60 },
      { kind: 'trip', fromMs: 60, toMs: 100, distanceM: 400, ongoing: false },
    ];
    assert.deepEqual(
      kinds(
        cutBreaks(
          day,
          [
            [40, 55],
            [45, 70],
          ],
          1_000,
        ),
      ),
      ['stop 0-40', 'unknown 40-70', 'trip 70-100'],
    );
  },
);

await check(
  'an upload writes the copy others read with every break cut, and leaves the full day whole',
  async () => {
    const db = memory(NY);
    const midnight = Date.UTC(2026, 11, 22, 5);
    workday(db, midnight);
    const lunch = midnight + 12 * HOUR;
    db.breaks = [
      { cid: 'a', startMs: lunch, endMs: lunch + HOUR },
      { cid: 'b', startMs: midnight + 2 * HOUR, endMs: midnight + 3 * HOUR },
    ];
    await updateHistory(db.store, 'kai', midnight + 17 * HOUR);
    const full = db.days.get('2026-12-22')!;
    const seen = db.shared.get('2026-12-22')!;
    assert.deepEqual(
      full.entries.map((e) => e.kind),
      ['stop', 'trip', 'stop'],
    );
    assert.deepEqual(
      seen.entries.map((e) => e.kind),
      ['stop', 'unknown', 'stop', 'trip', 'stop', 'unknown', 'stop'],
    );
    assert.ok(
      seen.entries.every(
        (e) =>
          e.kind === 'unknown' ||
          db.breaks.every(
            ({ startMs, endMs }) =>
              (e.toMs ?? Infinity) <= startMs || e.fromMs >= endMs,
          ),
      ),
      'nothing known inside a break',
    );
    assert.equal(seen.throughKey, full.throughKey);
  },
);

await check(
  'a break that starts after the day was worked out is cut from the copy at once',
  async () => {
    const db = memory(NY);
    const midnight = Date.UTC(2026, 11, 22, 5);
    workday(db, midnight);
    const now = midnight + 17 * HOUR;
    await updateHistory(db.store, 'kai', now);
    assert.deepEqual(
      db.shared.get('2026-12-22')!.entries.map((e) => e.kind),
      ['stop', 'trip', 'stop'],
    );
    // The break started an hour ago and runs on: "here now" at work is no longer shown.
    db.breaks = [{ cid: 'a', startMs: now - HOUR, endMs: now + 2 * HOUR }];
    const keys = await reshareAfterBreak(
      db.store,
      'kai',
      now - HOUR,
      now + 2 * HOUR,
      now,
    );
    assert.deepEqual(keys, ['2026-12-22']);
    const seen = db.shared.get('2026-12-22')!.entries;
    assert.deepEqual(kinds(seen.slice(-2)), [
      `stop ${seen.at(-2)!.fromMs}-${now - HOUR}`,
      `unknown ${now - HOUR}-${now}`,
    ]);
    assert.ok(db.days.get('2026-12-22')!.entries.at(-1)!.toMs === null);
  },
);

await check(
  'a break written while the copy is cut is picked up before the run ends',
  async () => {
    const db = memory(NY);
    const midnight = Date.UTC(2026, 11, 22, 5);
    workday(db, midnight);
    const write = db.store.writeSharedDay;
    let once = false;
    db.store.writeSharedDay = async (uid, key, day) => {
      await write(uid, key, day);
      if (!once) {
        once = true;
        db.breaks = [
          { cid: 'a', startMs: midnight + HOUR, endMs: midnight + 2 * HOUR },
        ];
      }
    };
    await updateHistory(db.store, 'kai', midnight + 17 * HOUR);
    assert.equal(db.shared.get('2026-12-22')!.entries[1].kind, 'unknown');
  },
);

await check(
  'shared days and breaks older than 30 days are removed with the days',
  async () => {
    const db = memory(NY);
    const now = Date.UTC(2026, 11, 22, 22);
    const old = { zone: NY, entries: [], computedAt: 0, throughKey: 0 };
    db.shared.set('2026-11-01', old);
    db.shared.set('2026-12-21', old);
    db.breaks = [
      { cid: 'a', startMs: now - 40 * DAY, endMs: now - 31 * DAY },
      { cid: 'a', startMs: now - 29 * DAY, endMs: now - 29 * DAY + HOUR },
    ];
    await updateHistory(db.store, 'kai', now);
    assert.deepEqual([...db.shared.keys()], ['2026-12-21']);
    assert.deepEqual(
      db.breaks.map((b) => b.startMs),
      [now - 29 * DAY],
    );
  },
);

// ---- a phone whose clock is wrong (#1842, #1841): the server's time decides ----------------------------------

/** Marks every point kept so far as one batch per hour, sent with the phone `offsetMs` behind the server. */
function markHourly(db: ReturnType<typeof memory>, offsetMs: number) {
  const keys = [...db.points.keys()].sort((a, b) => a - b);
  for (let i = 0; i < keys.length; ) {
    const hourEnd = keys[i] - (keys[i] % HOUR) + HOUR;
    let j = i;
    while (j + 1 < keys.length && keys[j + 1] < hourEnd) j += 1;
    db.mark(keys[i], keys[j], offsetMs);
    i = j + 1;
  }
}

await check('clock marks: a batch dates its own points, and overlapping batches add doubt', () => {
  const marks = readClockMarks({
    '1000': { fromMs: 500, sentAtMs: 10_000, updatedAt: 10_000 + HOUR },
    '3000': { fromMs: 1_001, sentAtMs: 20_000, updatedAt: 20_000 + HOUR },
    bad: { sentAtMs: 1, updatedAt: 2 },
    '4000': { sentAtMs: 1 },
  });
  assert.deepEqual(marks.map((m) => [m.fromMs, m.throughMs, m.offsetMs]), [
    [500, 1_000, HOUR],
    [1_001, 3_000, HOUR],
  ]);
  assert.deepEqual(pointClock(marks, 800), { offsetMs: HOUR, doubtMs: 0 });
  assert.deepEqual(pointClock(marks, 5_000), { offsetMs: null, doubtMs: CLOCK_DOUBT_MIN_MS });
  // The clock went back 2 h: a later batch covers keys an earlier one did.
  const back = [...marks, { fromMs: 900, throughMs: 2_000, offsetMs: 3 * HOUR }].sort((a, b) => a.throughMs - b.throughMs);
  assert.equal(pointClock(back, 950).doubtMs, 2 * HOUR);
  // The last batch sent is the one whose newest point is latest on the server's clock.
  assert.equal(latestOffsetMs(back), 3 * HOUR);
});

await check('a phone an hour fast: its day goes by the server\'s time, and a break still hides where it was', async () => {
  const db = memory(NY);
  const midnight = Date.UTC(2026, 11, 22, 5);
  const fast = HOUR;
  // Points keyed by a phone 1 h ahead of the server.
  const right = memory(NY);
  workday(right, midnight);
  for (const [at, p] of right.points) db.points.set(at + fast, p);
  markHourly(db, -fast);
  const lunch = midnight + 12 * HOUR;
  db.breaks = [{ cid: 'a', startMs: lunch, endMs: lunch + HOUR }];
  await updateHistory(db.store, 'kai', midnight + 17 * HOUR);
  const full = db.days.get('2026-12-22')!;
  // The drive starts at 8:00 server time, not 9:00 as the phone dated it.
  const trip = full.entries.find((e) => e.kind === 'trip')!;
  assert.equal(trip.fromMs, midnight + 8 * HOUR);
  assert.equal(full.clockDoubtMs, undefined, 'a steady clock is no doubt');
  const seen = db.shared.get('2026-12-22')!;
  assert.ok(
    seen.entries.some((e) => e.kind === 'unknown' && e.fromMs <= lunch && e.toMs >= lunch + HOUR),
    'the whole break is time not known',
  );
});

await check('an older app with no clock marks widens every break by the least doubt', async () => {
  const db = memory(NY, true);
  const midnight = Date.UTC(2026, 11, 22, 5);
  workday(db, midnight);
  const lunch = midnight + 12 * HOUR;
  db.breaks = [{ cid: 'a', startMs: lunch, endMs: lunch + HOUR }];
  await updateHistory(db.store, 'kai', midnight + 17 * HOUR);
  assert.equal(db.days.get('2026-12-22')!.clockDoubtMs, CLOCK_DOUBT_MIN_MS);
  const gap = db.shared
    .get('2026-12-22')!
    .entries.find((e) => e.kind === 'unknown' && e.fromMs < lunch + HOUR && e.toMs > lunch)!;
  assert.equal(gap.fromMs, lunch - CLOCK_DOUBT_MIN_MS);
  assert.equal(gap.toMs, lunch + HOUR + CLOCK_DOUBT_MIN_MS);
});

await check('a clock set back an hour mid-morning shows no hour twice', async () => {
  const db = memory(NY);
  const midnight = Date.UTC(2026, 11, 22, 5);
  // Home all morning: from 9:00 the phone's clock reads an hour behind, so it keys 9:00 to 12:00 as 8:00 to 11:00.
  for (let t = midnight; t < midnight + 9 * HOUR; t += 15 * MIN) db.add(t, HOME, 'HEARTBEAT');
  db.mark(midnight, midnight + 9 * HOUR - 15 * MIN, 0);
  const behind: number[] = [];
  for (let t = midnight + 9 * HOUR; t < midnight + 12 * HOUR; t += 15 * MIN) {
    db.add(t - HOUR + 7 * MIN, WORK, 'HEARTBEAT');
    behind.push(t - HOUR + 7 * MIN);
  }
  db.mark(behind[0], behind[behind.length - 1], HOUR);
  await updateHistory(db.store, 'kai', midnight + 13 * HOUR);
  const full = db.days.get('2026-12-22')!;
  const stops = full.entries.filter((e) => e.kind === 'stop');
  // Home until about 9:00, then work: never two stretches of the same hour.
  for (let i = 1; i < full.entries.length; i += 1)
    assert.ok(full.entries[i].fromMs >= full.entries[i - 1].fromMs, 'in order');
  assert.ok(stops.length >= 2, JSON.stringify(full.entries));
  assert.ok(full.clockDoubtMs! >= HOUR, 'the overlap is doubt');
});

await check('clock marks older than the days kept are removed', async () => {
  const db = memory(NY);
  const now = Date.UTC(2026, 11, 22, 17);
  db.add(now - HOUR, HOME, 'HEARTBEAT');
  db.mark(now - 40 * DAY, now - 40 * DAY, 0);
  db.mark(now - HOUR, now - HOUR, 0);
  await updateHistory(db.store, 'kai', now);
  assert.deepEqual(db.clock.map((m) => m.throughMs), [now - HOUR]);
});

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

await check(
  'nothing is shared before the person says yes, and days before the yes stay private',
  async () => {
    const db = memory(NY);
    db.shareStart = null;
    const start = Date.parse('2026-12-20T14:00:00Z');
    for (let i = 0; i < 6; i += 1) db.points.set(start + i * DAY, { ...HOME });
    db.points.set(start + 6 * DAY - HOUR, { ...WORK });
    const now = start + 6 * DAY;
    await updateHistory(db.store, 'kai', now);
    assert.ok(db.days.size >= 6);
    assert.equal(db.shared.size, 0);
    // Kai says yes on Dec 24: from that day on is shared, nothing before.
    db.shareStart = '2026-12-24';
    const sharedDays = await reshareFromStart(db.store, 'kai', now);
    assert.ok(sharedDays.length > 0);
    assert.ok([...db.shared.keys()].every((key) => key >= '2026-12-24'));
    assert.ok(db.shared.has('2026-12-24'));
    // Taking the yes back removes the whole shared copy.
    db.shareStart = null;
    await reshareFromStart(db.store, 'kai', now);
    assert.equal(db.shared.size, 0);
  },
);

// Owner, Dec 29: the 30-day cleanup runs on the server every day too, not only when the phone uploads, so a phone
// that stops uploading still has its old days, the copy others read, clock marks and breaks removed.
await check(
  'the daily job removes old history for a phone that stopped uploading',
  async () => {
    const db = memory(NY);
    const now = Date.UTC(2026, 11, 29, 17);
    const day = (): StoredDay => ({
      zone: NY,
      entries: [],
      computedAt: 1,
      throughKey: 1,
    });
    for (const key of ['2026-11-01', '2026-11-28', '2026-12-20']) {
      db.days.set(key, day());
      db.shared.set(key, day());
    }
    db.mark(now - 40 * DAY, now - 40 * DAY, 0);
    db.mark(now - 2 * DAY, now - 2 * DAY, 0);
    db.breaks = [
      { cid: 'family', startMs: now - 40 * DAY, endMs: now - 39 * DAY },
      { cid: 'family', startMs: now - 3 * DAY, endMs: now - 2 * DAY },
    ];
    // No points and no upload: only the daily job runs.
    const r = await removeOldHistoryForAll(db.store, ['kai', 'kai'], now);
    assert.deepEqual(r, { people: 1, days: 2, stopped: false });
    assert.deepEqual([...db.days.keys()], ['2026-12-20']);
    assert.deepEqual([...db.shared.keys()], ['2026-12-20']);
    assert.deepEqual(
      db.clock.map((m) => m.throughMs),
      [now - 2 * DAY],
    );
    assert.deepEqual(
      db.breaks.map((b) => b.startMs),
      [now - 3 * DAY],
    );
    assert.equal(db.points.size, 0);
  },
);

await check('the daily job stops at its deadline and says so', async () => {
  const db = memory(NY);
  let t = 0;
  const r = await removeOldHistoryForAll(
    db.store,
    ['a', 'b', 'c'],
    Date.UTC(2026, 11, 29),
    {
      deadlineMs: 2,
      clock: () => t++,
    },
  );
  assert.deepEqual(r, { people: 2, days: 0, stopped: true });
});

console.log(`waybi history checks passed (${passed})`);
