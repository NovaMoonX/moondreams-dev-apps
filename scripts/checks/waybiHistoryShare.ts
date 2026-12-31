// Each viewer's own copy of a person's day (functions/src/apps/waybi/historyShare.ts), on a fixed clock and a store in
// memory. These are the privacy promises of day history (plan.md, the owner's "Yes to all" on Dec 31):
// - no copy holds a stop or a route point from a break, a Hidden time, a block, or before the owner said yes;
// - Arrive & leave gets only times at its circle's places: no coordinates, streets, trips or routes;
// - a break from one circle leaves another circle's view as it was;
// - copies go when sharing is turned off, when two people no longer share a circle, after 30 days, and with the account;
// - a level or break picked with no signal hides its whole offline stretch, however late it reached the server;
// - only the one viewer can read a copy (the rule here, and live in scripts/checks/rtdbRules.py).
// Run: npm run check:waybi-history-share
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import type { DayEntry, RoutePoint } from '../../functions/src/apps/waybi/dayHistory.ts';
import { dayBounds, type StoredDay } from '../../functions/src/apps/waybi/historyDays.ts';
import {
  copyPath,
  keepStretch,
  markOf,
  picksPath,
  readStretch,
  readFacts,
  recordBlock,
  recordLevel,
  refreshBoth,
  refreshPair,
  removeOldShared,
  shareDays,
  sightAt,
  viewerDay,
  type LevelMark,
  type SharedDay,
  type ShareStore,
  type ViewerFacts,
} from '../../functions/src/apps/waybi/historyShare.ts';
import {
  PERSON_KEYS_UNDER_OTHERS,
  PERSON_NODES,
} from '../../functions/src/apps/waybi/accountDeletion.ts';

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`ok   ${name}`);
}

const NY = 'America/New_York';
const DAY = '2026-12-30';
const [START] = dayBounds(DAY, NY);
const H = 3_600_000;
const at = (hours: number) => START + hours * H;

const HOME = { lat: 40.6782, lon: -73.9442 };
const SCHOOL = { lat: 40.6829, lon: -73.9406 };
const HALSEY = { lat: 40.6856, lon: -73.9301 };

const route = (from: number, to: number, a: typeof HOME, b: typeof HOME): RoutePoint[] =>
  Array.from({ length: 7 }, (_, i) => ({
    lat: a.lat + ((b.lat - a.lat) * i) / 6,
    lon: a.lon + ((b.lon - a.lon) * i) / 6,
    atMs: from + ((to - from) * i) / 6,
  }));

// Kai's day: home, to school, school, to Halsey Street, Halsey, home again (pictures 6 and 8).
const entries: DayEntry[] = [
  { kind: 'stop', ...HOME, fromMs: at(0), toMs: at(8) },
  { kind: 'trip', fromMs: at(8), toMs: at(8.5), distanceM: 1500, ongoing: false, route: route(at(8), at(8.5), HOME, SCHOOL) },
  { kind: 'stop', ...SCHOOL, fromMs: at(8.5), toMs: at(15) },
  { kind: 'trip', fromMs: at(15), toMs: at(15.3), distanceM: 2200, ongoing: false, route: route(at(15), at(15.3), SCHOOL, HALSEY) },
  { kind: 'stop', ...HALSEY, fromMs: at(15.3), toMs: at(17.2) },
  { kind: 'trip', fromMs: at(17.2), toMs: at(17.6), distanceM: 2600, ongoing: false, route: route(at(17.2), at(17.6), HALSEY, HOME) },
  { kind: 'stop', ...HOME, fromMs: at(17.6), toMs: at(24) - 1 },
];
const KAI_DAY: StoredDay = { zone: NY, entries, computedAt: at(24) - 1, throughKey: at(23.9) };

const mark = (atMs: number, level: LevelMark['level'], breakUntil: number | null = null, goLiveUntil: number | null = null): LevelMark => ({
  atMs,
  level,
  breakUntil,
  goLiveUntil,
});

const familyPlaces = [
  { name: 'Home', lat: HOME.lat, lng: HOME.lon, radiusM: 150, quiet: false },
  { name: 'School', lat: SCHOOL.lat, lng: SCHOOL.lon, radiusM: 150, quiet: false },
];

const base = (over: Partial<ViewerFacts> = {}): ViewerFacts => ({
  circles: [
    {
      cid: 'family',
      name: 'Family',
      owner: [mark(at(-48), 'live')],
      viewer: [mark(at(-48), 'live')],
      places: familyPlaces,
      stretches: [],
      sharesDay: true,
    },
  ],
  consent: { startDay: '2026-12-01', offForViewer: false, yesDay: null },
  blocks: [],
  ...over,
});

/**
 * Every privacy promise, checked against the copy: nothing at all from a time the viewer could see nothing; a stop or a
 * route point only from a time at Live or On the map; Arrive & leave only as named places and "away".
 */
function leaks(copy: SharedDay | null, facts: ViewerFacts, day = DAY): string[] {
  if (copy === null) return [];
  const out: string[] = [];
  const sight = (t: number) => sightAt(facts, day, t).kind;
  for (const e of copy.entries) {
    const end = e.toMs ?? copy.computedAt;
    const mid = (e.fromMs + end) / 2;
    if (sight(e.fromMs) === 'none' || sight(Math.max(e.fromMs, end - 1)) === 'none')
      out.push(`${e.kind} at a time the viewer could see nothing`);
    if (e.kind === 'stop' || e.kind === 'trip' || e.kind === 'unknown')
      for (const t of [e.fromMs, mid, Math.max(e.fromMs, end - 1)])
        if (sight(t) !== 'full') out.push(`${e.kind} with places at a ${sight(t)} time`);
    if (e.kind === 'trip')
      for (const p of e.route ?? []) if (sight(p.atMs) !== 'full') out.push(`route point at a ${sight(p.atMs)} time`);
    if ((e.kind === 'atPlace' || e.kind === 'away') && sight(mid) !== 'places')
      out.push(`${e.kind} at a ${sight(mid)} time`);
  }
  return out;
}

const kinds = (copy: SharedDay | null) => copy?.entries.map((e) => e.kind) ?? [];

await check('Live or On the map all day: the whole day, routes included', () => {
  const facts = base();
  const copy = viewerDay(KAI_DAY, DAY, facts);
  assert.deepEqual(kinds(copy), ['stop', 'trip', 'stop', 'trip', 'stop', 'trip', 'stop']);
  assert.equal(copy!.entries.filter((e) => e.kind === 'trip' && e.route).length, 3);
  assert.deepEqual(leaks(copy, facts), []);
});

await check('a break: "Took a break" in its place, and no stop or route point from it', () => {
  // A break from Family 15:05 to 16:25, through the trip to Halsey Street and into the stop there (picture 8).
  const facts = base();
  facts.circles[0].owner.push(mark(at(15.05), 'live', at(16.4)));
  const copy = viewerDay(KAI_DAY, DAY, facts);
  assert.deepEqual(leaks(copy, facts), []);
  const brk = copy!.entries.find((e) => e.kind === 'break');
  assert.ok(brk && brk.fromMs === at(15.05) && brk.toMs === at(16.4));
  // The trip to Halsey starts before the break: only its first minutes are kept, with only those route points.
  const toHalsey = copy!.entries.find((e) => e.kind === 'trip' && e.fromMs === at(15));
  assert.ok(toHalsey && toHalsey.kind === 'trip' && toHalsey.toMs === at(15.05));
  assert.ok((toHalsey.route ?? []).every((p) => p.atMs < at(15.05)));
});

await check('a break from Friends leaves Family seeing what Family saw: the real stops', () => {
  const facts = base();
  facts.circles.push({
    cid: 'friends',
    name: 'Friends',
    owner: [mark(at(-48), 'places'), mark(at(15.05), 'places', at(16.4))],
    viewer: [mark(at(-48), 'live')],
    places: [],
    sharesDay: true,
    stretches: [],
  });
  const copy = viewerDay(KAI_DAY, DAY, facts);
  assert.ok(!kinds(copy).includes('break'));
  assert.deepEqual(kinds(copy), ['stop', 'trip', 'stop', 'trip', 'stop', 'trip', 'stop']);
  assert.deepEqual(leaks(copy, facts), []);
});

await check('Hidden: "Hidden" for that time, and nothing of where', () => {
  const facts = base();
  facts.circles[0].owner.push(mark(at(12), 'nothing'), mark(at(18), 'live'));
  const copy = viewerDay(KAI_DAY, DAY, facts);
  assert.deepEqual(leaks(copy, facts), []);
  const hidden = copy!.entries.filter((e) => e.kind === 'hidden');
  assert.equal(hidden.length, 1);
  assert.equal(hidden[0].fromMs, at(12));
  assert.equal(hidden[0].toMs, at(18));
  // Every route between noon and 6 PM is gone, the drive home included.
  for (const e of copy!.entries)
    if (e.kind === 'trip') for (const p of e.route ?? []) assert.ok(p.atMs < at(12) || p.atMs >= at(18));
});

await check("Arrive & leave: only the circle's places and \"Away from Family's places\", never where or a route", () => {
  const facts = base();
  facts.circles[0].owner = [mark(at(-48), 'places')];
  const copy = viewerDay(KAI_DAY, DAY, facts);
  assert.deepEqual(leaks(copy, facts), []);
  for (const e of copy!.entries) {
    assert.ok(e.kind === 'atPlace' || e.kind === 'away', `no ${e.kind} at Arrive & leave`);
    assert.ok(!('lat' in e) && !('lon' in e) && !('route' in e));
  }
  assert.deepEqual(
    copy!.entries.map((e) => (e.kind === 'atPlace' ? e.place : e.kind === 'away' ? `away:${e.circle}` : e.kind)),
    ['Home', 'away:Family', 'School', 'away:Family', 'Home'],
  );
});

await check('Arrive & leave: a place the person keeps quiet is "away" too', () => {
  const facts = base();
  facts.circles[0].owner = [mark(at(-48), 'places')];
  facts.circles[0].places = familyPlaces.map((p) => (p.name === 'School' ? { ...p, quiet: true } : p));
  const copy = viewerDay(KAI_DAY, DAY, facts);
  assert.ok(!copy!.entries.some((e) => e.kind === 'atPlace' && e.place === 'School'));
});

await check('Go Live from Arrive & leave shows the whole day for its time only', () => {
  const facts = base();
  facts.circles[0].owner = [mark(at(-48), 'places'), mark(at(15), 'places', null, at(15.3))];
  const copy = viewerDay(KAI_DAY, DAY, facts);
  assert.deepEqual(leaks(copy, facts), []);
  const trips = copy!.entries.filter((e) => e.kind === 'trip');
  assert.equal(trips.length, 1);
  assert.equal(trips[0].fromMs, at(15));
});

await check('a block: "Hidden" for its time, and no stop or route point from it', () => {
  const facts = base({ blocks: [{ fromMs: at(10), toMs: at(16) }] });
  const copy = viewerDay(KAI_DAY, DAY, facts);
  assert.deepEqual(leaks(copy, facts), []);
  assert.ok(copy!.entries.some((e) => e.kind === 'hidden' && e.fromMs === at(10) && e.toMs === at(16)));
  assert.ok(!copy!.entries.some((e) => e.kind === 'trip' && e.fromMs === at(15)));
});

await check('nothing from before the yes: no copy of an earlier day, nothing before joining the circle', () => {
  assert.equal(viewerDay(KAI_DAY, DAY, base({ consent: { startDay: '2026-12-31', offForViewer: false, yesDay: null } })), null);
  const joined = base();
  joined.circles[0].viewer = [mark(at(14), 'live')];
  const copy = viewerDay(KAI_DAY, DAY, joined);
  assert.deepEqual(leaks(copy, joined), []);
  assert.ok(copy!.entries.every((e) => e.fromMs >= at(14)));
  // Someone whose level the server never kept yet (from before this release): nothing until the first record.
  const unknown = base();
  unknown.circles[0].owner = [];
  assert.equal(viewerDay(KAI_DAY, DAY, unknown), null);
});

await check('turned off for one person, or for the circle, shares nothing; a yes to their ask shares again', () => {
  assert.equal(viewerDay(KAI_DAY, DAY, base({ consent: { startDay: '2026-12-01', offForViewer: true, yesDay: null } })), null);
  const circleOff = base();
  circleOff.circles[0].sharesDay = false;
  assert.equal(viewerDay(KAI_DAY, DAY, circleOff), null);
  circleOff.consent.yesDay = DAY;
  assert.notEqual(viewerDay(KAI_DAY, DAY, circleOff), null);
});

// ---- The runs, on a store in memory ----

function memoryStore(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = structuredClone(initial);
  const get = (path: string) => path.split('/').reduce<unknown>((n, k) => (n && typeof n === 'object' ? (n as Record<string, unknown>)[k] : undefined), data) ?? null;
  const set = (path: string, value: unknown) => {
    const keys = path.split('/');
    let n = data as Record<string, unknown>;
    for (const k of keys.slice(0, -1)) n = (n[k] ??= {}) as Record<string, unknown>;
    if (value === null) delete n[keys[keys.length - 1]];
    else n[keys[keys.length - 1]] = structuredClone(value);
  };
  const store: ShareStore = {
    read: async (path) => structuredClone(get(path)),
    write: async (path, value) => set(path, value),
    keys: async (path) => {
      const v = get(path);
      return v && typeof v === 'object' ? Object.keys(v) : [];
    },
  };
  return { store, get };
}

const world = () =>
  memoryStore({
    waybi: {
      userCircles: { kai: { family: true }, mom: { family: true }, sam: { family: true } },
      circles: {
        family: { meta: { name: 'Family' }, members: { kai: { level: 'live' }, mom: { level: 'live' }, sam: { level: 'places' } } },
      },
      historyTimes: {
        kai: { family: { [at(-48)]: { level: 'live' } } },
        mom: { family: { [at(-48)]: { level: 'live' } } },
        sam: { family: { [at(-48)]: { level: 'places' } } },
      },
      historyStart: { kai: { day: '2026-12-01', at: at(-720) } },
      history: { kai: { days: { [DAY]: KAI_DAY } } },
    },
  });

await check('after an upload: each viewer gets their own copy, cut for them', async () => {
  const { store, get } = world();
  const r = await shareDays(store, 'kai', [[DAY, KAI_DAY]]);
  assert.deepEqual(r, { viewers: 2, copies: 2 });
  assert.ok(get(`${copyPath('kai', 'mom')}/days/${DAY}`));
  assert.ok(get(`${copyPath('kai', 'sam')}/days/${DAY}`));
  // Each copy under its own viewer, so a rule on that viewer's id is all that guards it.
  assert.equal(get(`${copyPath('kai', 'mom')}/days/${DAY}`) === get(`${copyPath('kai', 'sam')}/days/${DAY}`), false);
});

await check('nobody has said yes: no copies, and the run reads no one', async () => {
  const { store, get } = world();
  await store.write('waybi/historyStart/kai', null);
  const reads: string[] = [];
  const counting: ShareStore = { ...store, read: (p) => (reads.push(p), store.read(p)) };
  assert.deepEqual(await shareDays(counting, 'kai', [[DAY, KAI_DAY]]), { viewers: 0, copies: 0 });
  assert.deepEqual(reads, ['waybi/historyStart/kai']);
  assert.equal(get('waybi/historyShared'), null);
});

await check('sharing turned off for one person: their copies go', async () => {
  const { store, get } = world();
  await shareDays(store, 'kai', [[DAY, KAI_DAY]]);
  await store.write('waybi/historyOff/kai/people/mom', true);
  await refreshPair(store, 'kai', 'mom');
  assert.equal(get(copyPath('kai', 'mom')), null);
  assert.ok(get(copyPath('kai', 'sam')));
});

await check('leaving the circle: copies go both ways', async () => {
  const { store, get } = world();
  await store.write('waybi/historyStart/mom', { day: '2026-12-01', at: at(-720) });
  await shareDays(store, 'kai', [[DAY, KAI_DAY]]);
  await store.write(copyPath('mom', 'kai'), { days: { [DAY]: { zone: NY, computedAt: 1, entries: [] } } });
  await store.write('waybi/circles/family/members/mom', null);
  await store.write('waybi/userCircles/mom', null);
  await refreshBoth(store, 'mom', 'kai');
  assert.equal(get(copyPath('kai', 'mom')), null);
  assert.equal(get(copyPath('mom', 'kai')), null);
});

await check('a block removes the copies while it lasts, and an unblock writes them again with "Hidden" for it', async () => {
  const { store, get } = world();
  await shareDays(store, 'kai', [[DAY, KAI_DAY]]);
  await recordBlock(store, 'kai', 'mom', true, at(10));
  await refreshPair(store, 'kai', 'mom');
  assert.equal(get(copyPath('kai', 'mom')), null);
  await recordBlock(store, 'kai', 'mom', false, at(16));
  await refreshPair(store, 'kai', 'mom');
  const copy = get(`${copyPath('kai', 'mom')}/days/${DAY}`) as SharedDay;
  assert.deepEqual(leaks(copy, await readFacts(store, 'kai', 'mom')), []);
  assert.ok(copy.entries.some((e) => e.kind === 'hidden'));
});

await check('the server keeps a level change, once, and nothing for a write that changes neither level nor break', async () => {
  const { store, get } = world();
  assert.equal(await recordLevel(store, 'family', 'kai', { level: 'live', name: 'Kai' }, at(1)), false);
  assert.equal(await recordLevel(store, 'family', 'kai', { level: 'nothing' }, at(2)), true);
  assert.equal(await recordLevel(store, 'family', 'kai', null, at(3)), true);
  const kept = get('waybi/historyTimes/kai/family') as Record<string, { level: string }>;
  assert.deepEqual(Object.values(kept).map((m) => m.level), ['live', 'nothing', 'gone']);
  assert.deepEqual(markOf(null, 5).level, null);
});

await check('copies older than 30 days go, and level records keep only the one that was in force', async () => {
  const { store, get } = world();
  await store.write(`${copyPath('kai', 'mom')}/days/2026-11-20`, { zone: NY, computedAt: 1, entries: [] });
  await store.write(`${copyPath('kai', 'mom')}/days/${DAY}`, { zone: NY, computedAt: 1, entries: [] });
  await store.write('waybi/historyTimes/kai/family', {
    [at(-24 * 40)]: { level: 'live' },
    [at(-24 * 35)]: { level: 'places' },
    [at(-1)]: { level: 'live' },
  });
  const now = at(24);
  await removeOldShared(store, 'kai', '2026-12-01', now);
  assert.equal(get(`${copyPath('kai', 'mom')}/days/2026-11-20`), null);
  assert.ok(get(`${copyPath('kai', 'mom')}/days/${DAY}`));
  assert.deepEqual(Object.keys(get('waybi/historyTimes/kai/family') as object).length, 2);
});

await check('in a circle since before the server kept levels: kept from now, and nothing shared from before', async () => {
  const { store, get } = world();
  await store.write('waybi/historyTimes', null);
  const facts = await readFacts(store, 'kai', 'mom', at(15));
  assert.ok(get('waybi/historyTimes/kai/family'));
  assert.ok(get('waybi/historyTimes/mom/family'));
  const copy = viewerDay(KAI_DAY, DAY, facts);
  assert.ok(copy !== null && copy.entries.every((e) => e.fromMs >= at(15)));
  assert.deepEqual(leaks(copy, facts), []);
});


// ---- Offline stretches (Nova's yes, Dec 31): a level or break picked with no signal reaches the server late ----

const sent = (fromAgoH: number, toAgoH: number | null, sentAtH: number) => ({
  fromAgoMs: fromAgoH * H,
  ...(toAgoH === null ? {} : { toAgoMs: toAgoH * H }),
  sentAt: at(sentAtH),
});

await check('offline stretch: worked back from the server time, never later than it arrived, never older than 31 days', () => {
  assert.deepEqual(readStretch(sent(6, 1, 18)), { fromMs: at(12), toMs: at(17) });
  // Still showing less when sent: the member record carries on from the server's time.
  assert.deepEqual(readStretch(sent(6, null, 18)), { fromMs: at(12), toMs: at(18) });
  // A phone that says it ended after it was sent (a clock jump) can't push the end past the server's time.
  assert.deepEqual(readStretch({ fromAgoMs: 6 * H, toAgoMs: -2 * H, sentAt: at(18) }), { fromMs: at(12), toMs: at(18) });
  assert.equal(readStretch({ fromAgoMs: 40 * 24 * H, sentAt: at(18) })!.fromMs, at(18) - 31 * 24 * H);
  assert.equal(readStretch({ fromAgoMs: 'x', sentAt: at(18) }), null);
  assert.equal(readStretch(null), null);
});

await check('offline stretch: Hidden then back before the signal returned still hides that time', () => {
  // The server's marks never changed (the picks cancelled out); only the stretch knows.
  const facts = base();
  facts.circles[0].stretches = [readStretch(sent(6, 1, 18))!];
  const copy = viewerDay(KAI_DAY, DAY, facts);
  assert.deepEqual(leaks(copy, facts), []);
  const hidden = copy!.entries.filter((e) => e.kind === 'hidden');
  assert.deepEqual(hidden.map((e) => [e.fromMs, e.toMs]), [[at(12), at(17)]]);
  for (const e of copy!.entries) {
    if (e.kind === 'stop') assert.ok(e.toMs !== null && (e.toMs <= at(12) || e.fromMs >= at(17)), 'no stop in the stretch');
    if (e.kind === 'trip') for (const p of e.route ?? []) assert.ok(p.atMs < at(12) || p.atMs >= at(17));
  }
});

await check('offline stretch: Hidden, On the map, Hidden again: the whole run stays hidden', () => {
  const facts = base();
  // The server got only the last pick, Hidden, at 6 PM; the stretch covers from the first Hidden at noon.
  facts.circles[0].owner.push(mark(at(18), 'nothing'));
  facts.circles[0].stretches = [readStretch(sent(6, null, 18))!];
  const copy = viewerDay(KAI_DAY, DAY, facts);
  assert.deepEqual(leaks(copy, facts), []);
  assert.ok(!copy!.entries.some((e) => e.kind === 'stop' && (e.toMs ?? Infinity) > at(12)));
});

await check('offline stretch: the spots arrive first and the stretch after: the copies are written again without them', async () => {
  const { store, get } = world();
  await shareDays(store, 'kai', [[DAY, KAI_DAY]]);
  const stopsIn = (viewer: string) =>
    ((get(`${copyPath('kai', viewer)}/days/${DAY}`) as SharedDay).entries ?? []).filter(
      (e) => (e.kind === 'stop' || e.kind === 'atPlace') && (e.toMs ?? Infinity) > at(12) && e.fromMs < at(17),
    );
  assert.ok(stopsIn('mom').length > 0, 'the fixture shows something in the stretch before it arrives');
  await store.write(picksPath('kai', 'family'), sent(6, 1, 18));
  // What syncWaybiDayStretch does on that write: keep the old one (none here), then write every copy again.
  await keepStretch(store, 'kai', 'family', null);
  for (const viewer of ['mom', 'sam']) await refreshPair(store, 'kai', viewer);
  assert.deepEqual(stopsIn('mom'), []);
  assert.deepEqual(stopsIn('sam'), []);
});

await check('offline stretch: two in a row: the first is kept when the second replaces it', async () => {
  const { store, get } = world();
  const first = sent(10, 9, 15); // 5 AM to 6 AM, sent at 3 PM
  await store.write(picksPath('kai', 'family'), first);
  // The second replaces it before any upload used the first: the trigger keeps the old value it was handed.
  await store.write(picksPath('kai', 'family'), sent(6, 1, 18));
  assert.equal(await keepStretch(store, 'kai', 'family', first), true);
  const facts = await readFacts(store, 'kai', 'mom', at(18));
  assert.deepEqual(
    facts.circles[0].stretches.map((s) => [s.fromMs, s.toMs]),
    [
      [at(5), at(6)],
      [at(12), at(17)],
    ],
  );
  const copy = viewerDay(KAI_DAY, DAY, facts);
  assert.deepEqual(leaks(copy, facts), []);
  assert.ok(copy!.entries.some((e) => e.kind === 'hidden' && e.fromMs === at(5) && e.toMs === at(6)));
  assert.ok(get(`waybi/historyTimes/kai/family/s${at(5)}`));
});

await check('offline stretch: gone after 31 days, kept ones and the newest alike', async () => {
  const { store, get } = world();
  await store.write(picksPath('kai', 'family'), sent(6, 1, 18));
  await keepStretch(store, 'kai', 'family', sent(10, 9, 15));
  await removeOldShared(store, 'kai', '2026-12-01', at(18) + 20 * 24 * H);
  assert.ok(get(picksPath('kai', 'family')));
  assert.ok(get(`waybi/historyTimes/kai/family/s${at(5)}`));
  await removeOldShared(store, 'kai', '2027-01-30', at(18) + 33 * 24 * H);
  assert.equal(get(picksPath('kai', 'family')), null);
  assert.equal(get(`waybi/historyTimes/kai/family/s${at(5)}`), null);
});

await check('account deletion removes every record of day sharing, theirs and theirs under others', () => {
  for (const node of ['history', 'historyShared', 'historyOff', 'historyAsks', 'historyYes', 'historyStart', 'historyTimes', 'historyBlocks', 'historyPicks'])
    assert.ok((PERSON_NODES as readonly string[]).includes(node), node);
  const under = PERSON_KEYS_UNDER_OTHERS.map((f) => f('OTHER', 'ME'));
  for (const path of ['waybi/historyShared/OTHER/ME', 'waybi/historyYes/OTHER/ME', 'waybi/historyAsks/OTHER/ME', 'waybi/historyBlocks/OTHER/ME'])
    assert.ok(under.includes(path), path);
});

await check('the rules: a copy is read only by its own viewer, never while blocked; the server-only records by nobody', () => {
  const w = JSON.parse(readFileSync('database.rules.json', 'utf8')).rules.waybi;
  const read: string = w.historyShared.$owner.$viewer['.read'];
  assert.ok(read.startsWith('auth != null && auth.uid === $viewer && $viewer !== $owner'));
  assert.ok(read.includes("!root.child('waybi/blocks/' + $owner + '/' + auth.uid).exists()"));
  assert.equal(w.historyShared.$owner['.read'], undefined);
  assert.equal(w.historyShared.$owner['.write'], false);
  for (const node of ['historyTimes', 'historyBlocks']) {
    assert.equal(w[node]['.read'], false);
    assert.equal(w[node]['.write'], false);
  }
  // The offline stretch: only its owner writes it, while in the circle, with the server's time; nobody reads it.
  const pick = w.historyPicks.$uid.$cid;
  assert.equal(pick['.read'], 'false');
  assert.ok(pick['.write'].startsWith('auth != null && auth.uid === $uid'));
  assert.ok(pick['.validate'].includes("newData.child('sentAt').val() === now"));
});

console.log(`\nwaybi history share checks passed (${passed})`);
