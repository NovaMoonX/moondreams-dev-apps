import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  canSeeSpot,
  clearOver,
  COUNT_GAP_MS,
  isOver,
  type LookCount,
  type LookCountStore,
  lookPush,
  NOTIFY_GAP_MS,
  noteLook,
  overLooks,
  readLookCount,
  recordLook,
} from '../../functions/src/apps/waybi/lookCount.ts';
import { cleanPush } from '../../functions/src/apps/waybi/waybiPush.ts';
import { SAY_AGAIN_MS } from '../../native/waybi/src/looked/lookedModel.ts';

// Who looked at you today (#1771): what the server counts, when it notifies, and that a look never gives a block away.
// On a fixed clock and an in-memory database. Run: npm run check:waybi-look-count

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed += 1;
  console.log(`ok   ${name}`);
};

const NOW = Date.UTC(2026, 11, 28, 15, 0, 0);
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = '2026-12-28';
const sees = { canSee: true, blocked: false, wantsToKnow: false };
const wants = { ...sees, wantsToKnow: true };
const at = (countedAt: number, extra: Partial<LookCount> = {}): LookCount => ({
  day: DAY,
  count: 1,
  countedAt,
  ...extra,
});

await check('the first look of the day counts one, and notifies nobody by default', () =>
  assert.deepEqual(noteLook(null, 'opened', sees, DAY, NOW), { next: at(NOW), notify: false }));
await check('an hour on the map is 12 looks at most', () => {
  let record: LookCount | null = null;
  for (let t = 0; t < HOUR; t += 30_000) record = noteLook(record, 'seen', sees, DAY, NOW + t).next ?? record;
  assert.equal(record?.count, 12);
});
await check('someone who turned it on is notified when they are opened, never when only seen', () => {
  assert.equal(noteLook(null, 'seen', wants, DAY, NOW).notify, false);
  assert.equal(noteLook(null, 'opened', wants, DAY, NOW).notify, true);
});
await check('seen, then opened a minute later: one look, one notification', () => {
  const first = noteLook(null, 'seen', wants, DAY, NOW).next;
  const second = noteLook(first, 'opened', wants, DAY, NOW + MIN);
  assert.deepEqual(second, { next: at(NOW, { notifiedAt: NOW + MIN }), notify: true });
  assert.deepEqual(noteLook(second.next, 'opened', wants, DAY, NOW + 2 * MIN), { next: null, notify: false });
});
await check('a second notification waits 5 min', () => {
  const before = at(NOW, { notifiedAt: NOW });
  assert.equal(noteLook(before, 'opened', wants, DAY, NOW + 5 * MIN - 1).notify, false);
  assert.equal(noteLook(before, 'opened', wants, DAY, NOW + 5 * MIN).notify, true);
});
await check('a new day starts over, one look across midnight stays one, and only today is kept', () => {
  const next = noteLook(at(NOW, { count: 9 }), 'seen', sees, '2026-12-29', NOW + HOUR).next;
  assert.deepEqual(next, { day: '2026-12-29', count: 1, countedAt: NOW + HOUR });
  assert.equal(noteLook(at(NOW), 'seen', sees, '2026-12-29', NOW + 3 * MIN).next, null);
  assert.deepEqual(
    noteLook(at(NOW, { count: 4 }), 'opened', wants, '2026-12-29', NOW + MIN).next,
    at(NOW, { count: 4, notifiedAt: NOW + MIN }),
  );
  assert.ok(isOver(at(NOW), '2026-12-29') && !isOver(at(NOW), DAY));
});
await check('a clock set back never stops the count, and a broken record reads as none', () => {
  assert.equal(noteLook(at(NOW + HOUR), 'seen', sees, DAY, NOW).next?.count, 2);
  [null, 3, {}, { day: DAY }, { day: DAY, count: 'x', countedAt: NOW }].forEach((bad) =>
    assert.equal(readLookCount(bad), null),
  );
});
await check('the phone and the server hold the same times', () =>
  assert.ok(SAY_AGAIN_MS === COUNT_GAP_MS && COUNT_GAP_MS === NOTIFY_GAP_MS));

/** A flat database: paths to values, with a node's children found under it. */
function memory(values: Record<string, unknown>) {
  const reads: string[] = [];
  const store: LookCountStore = {
    read: async (path) => {
      reads.push(path);
      return values[path] ?? null;
    },
    change: async (path, update) => {
      const next = update(values[path] ?? null);
      if (next === undefined) return false;
      values[path] = next;
      return true;
    },
    removeOver: async (person, viewers, isStillOver) => {
      const list = values[`waybi/whoLooked/${person}`] as Record<string, unknown>;
      const gone = viewers.filter((viewer) => isStillOver(list[viewer]));
      gone.forEach((viewer) => delete list[viewer]);
      return gone.length;
    },
  };
  return { store, values, reads };
}

const member = (level: string, extra = {}) => ({ joinedAt: 1, level, ...extra });
/** Kai shares with Robin through one circle, On the map unless said otherwise. */
const circle = (kai: unknown = member('live'), more: Record<string, unknown> = {}) => ({
  'waybi/access/kai/robin': { spot: { via: 'c1', from: 0 }, places: { via: 'c1', from: 0 } },
  'waybi/circles/c1/members/kai': kai,
  'waybi/circles/c1/members/robin': member('nothing'),
  'waybi/history/kai/zone': 'America/New_York',
  ...more,
});
const LIST = 'waybi/whoLooked/kai/robin';
const look = (values: Record<string, unknown>, kind: 'seen' | 'opened' = 'opened') =>
  recordLook(memory(values).store, 'robin', 'kai', kind, NOW);

await check('a look counts for someone who can see the spot, Hidden or not themselves, by the day where Kai lives', async () => {
  const { store, values } = memory(circle());
  assert.deepEqual(await recordLook(store, 'robin', 'kai', 'seen', NOW), { counted: true, notify: false });
  assert.deepEqual(values[LIST], at(NOW));
  // 3 AM in London is still the evening before in New York.
  const late = memory(circle());
  await recordLook(late.store, 'robin', 'kai', 'seen', Date.UTC(2026, 11, 29, 3));
  assert.equal((late.values[LIST] as LookCount).day, DAY);
});
await check('nobody who cannot see the spot is counted: Hidden, Arrive & leave, a break, out of the circle, a deleted account', async () => {
  const none = { counted: false, notify: false };
  const cases = [
    circle(member('nothing')),
    circle(member('places')),
    circle(member('live', { breakUntil: NOW + HOUR })),
    circle(null),
    { ...circle(), 'waybi/circles/c1/members/robin': null },
    { ...circle(), 'waybi/access/kai/robin': null },
    { ...circle(), 'waybi/deletions/kai': { requestedAt: 1 } },
  ];
  for (const values of cases) {
    assert.deepEqual(await look(values), none);
    assert.equal((values as Record<string, unknown>)[LIST], undefined);
  }
});
await check('a one-to-one share, Live, and a running Go Live let someone look; ended ones do not', async () => {
  const { store } = memory({ 'waybi/direct/kai/robin/until': NOW + 1 });
  assert.equal(await canSeeSpot(store, 'kai', 'robin', NOW), true);
  assert.equal(await canSeeSpot(store, 'kai', 'robin', NOW + 1), false);
  assert.equal(await canSeeSpot(memory(circle(member('stream'))).store, 'kai', 'robin', NOW), true);
  const goLive = (until: number) =>
    memory({ ...circle(member('places', { goLive: { until } })), 'waybi/access/kai/robin': { goLive: { via: 'c1', from: 0 } } }).store;
  assert.equal(await canSeeSpot(goLive(NOW + 1), 'kai', 'robin', NOW), true);
  assert.equal(await canSeeSpot(goLive(NOW - 1), 'kai', 'robin', NOW), false);
});

// The blocking record's rule: the person blocked must not find out from Waybi.
await check('once Kai blocks Robin, Robin looking counts nothing and notifies nobody, even before the sync catches up', async () => {
  const values = circle(member('live'), {
    'waybi/blocks/kai/robin': { at: 1 },
    'waybi/settings/kai/lookAlerts': true,
  });
  assert.deepEqual(await look(values), { counted: false, notify: false });
  assert.equal((values as Record<string, unknown>)[LIST], undefined);
});
await check('once Robin blocks Kai, Robin is not counted on the list of Kai either', async () => {
  const values = circle(member('live'), { 'waybi/blocks/robin/kai': { at: 1 }, 'waybi/settings/kai/lookAlerts': true });
  assert.deepEqual(await look(values), { counted: false, notify: false });
});
await check('a block leaves what was counted before it on the list of the person who was blocked', async () => {
  // Robin looked 3 times, then blocked Kai: the row on Kai's list neither grows nor goes away.
  const before = at(NOW - HOUR, { count: 3 });
  const values: Record<string, unknown> = circle(member('live'), { 'waybi/blocks/robin/kai': { at: 1 }, [LIST]: before });
  await look(values);
  assert.deepEqual(values[LIST], before);
});
await check('the setting decides the notification, and looking at yourself is nothing', async () => {
  assert.equal((await look(circle(member('live'), { 'waybi/settings/kai/lookAlerts': true }))).notify, true);
  assert.equal((await look(circle(member('live'), { 'waybi/settings/kai/lookAlerts': false }))).notify, false);
  assert.deepEqual(await recordLook(memory({}).store, 'kai', 'kai', 'opened', NOW), { counted: false, notify: false });
});
await check('the notification is quiet, says who, opens the Sharing tab, and survives a missing name', () => {
  const push = cleanPush(lookPush('Kai', 'kai-1'));
  assert.equal(push.title, 'Kai is looking at your spot');
  assert.deepEqual([push.quiet, push.path, push.collapseKey], [true, '/sharing', 'look.kai-1']);
  assert.equal(lookPush('', 'x').title, 'Someone is looking at your spot');
});
await check('only days that are over are deleted, by the day of the person looked at', () => {
  const records = { a: at(NOW), b: at(NOW, { day: '2026-12-27' }), c: 'broken' };
  assert.deepEqual(overLooks(records, 'America/New_York', NOW), ['b', 'c']);
  // Already the 29th in Tokyo.
  assert.deepEqual(overLooks(records, 'Asia/Tokyo', NOW), ['a', 'b', 'c']);
  assert.deepEqual(overLooks(null, null, NOW), []);
});
await check('the hourly deletion takes yesterday, keeps today, and one failure stops nobody else', async () => {
  const lists: Record<string, unknown> = {
    'waybi/whoLooked/kai': { a: at(NOW), b: at(NOW, { day: '2026-12-27' }) },
    'waybi/history/kai/zone': 'America/New_York',
    'waybi/whoLooked/mom': { a: at(NOW, { day: '2026-12-27' }) },
  };
  const { store } = memory(lists);
  const errors: unknown[] = [];
  const read = async (path: string) => {
    if (path.includes('/sam')) throw new Error('unavailable');
    return store.read(path);
  };
  const result = await clearOver({ ...store, read }, ['kai', 'sam', 'mom'], NOW, (error) => errors.push(error));
  assert.deepEqual(result, { removed: 2, failed: 1 });
  assert.equal(errors.length, 1);
  assert.deepEqual(lists['waybi/whoLooked/kai'], { a: at(NOW) });
  assert.deepEqual(lists['waybi/whoLooked/mom'], {});
  // Just after midnight in New York the 28th is over, and goes at the next run.
  await clearOver(store, ['kai'], Date.UTC(2026, 11, 29, 5, 30), () => {});
  assert.deepEqual(lists['waybi/whoLooked/kai'], {});
});

await check('the hourly account job deletes old counts first, and a failure there keeps it from counting as done', () => {
  const job = readFileSync(new URL('../../functions/src/apps/waybi/deleteDueWaybiAccounts.ts', import.meta.url), 'utf8');
  assert.match(job, /const looks = await clearOldLooks\(\);\s+const counts = await deleteDueAccounts\(/);
  assert.match(job, /counts\.failed === 0 && looks\.failed === 0\)\s+await markJobDone\(/);
});

console.log(`waybi look count checks passed (${passed})`);
