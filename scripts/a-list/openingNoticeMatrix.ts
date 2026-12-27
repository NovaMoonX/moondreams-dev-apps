import assert from 'node:assert/strict';

import { initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

import {
  runOpeningNotice,
  type OpeningNotice,
  type OpeningNoticeRecord,
} from '../../functions/src/apps/a-list/sendOpeningNotice.ts';

if (!process.env.FIRESTORE_EMULATOR_HOST)
  throw new Error('Run against the emulator only.');

const db = getFirestore(initializeApp({ projectId: 'demo-opening-notice' }));
const functionsDb = db as unknown as Parameters<typeof runOpeningNotice>[0];
const day = (text: string) => Date.parse(`${text}T00:00:00Z`);
// Thursday 2026-12-24, 10:05 AM in New York and 7:05 AM in Los Angeles.
const NOW = Date.parse('2026-12-24T15:05:00Z');
const HOUR = 3_600_000;

type Members = ReturnType<Firestore['collection']>;
const members: Members = db.collection('apps/a-list/memberships');

const addMember = async (
  uid: string,
  openingAlerts: { isOn: boolean; timeZone: string | null } | null,
  movies: Record<string, string | null>,
) => {
  await members.doc(uid).set({ uid, openingAlerts });
  await Promise.all(
    Object.entries(movies).map(([key, date]) =>
      members
        .doc(uid)
        .collection('watchlist')
        .doc(key)
        .set({
          movieKey: key,
          movie: {
            title: key,
            releaseDate: date === null ? null : day(date),
            posterUrl: null,
            runtimeMinutes: null,
            contentRating: null,
          },
          priority: 'WANT_TO_SEE',
          archivedAt: key.endsWith('-archived') ? NOW : null,
        }),
    ),
  );
};

const NEW_YORK = { isOn: true, timeZone: 'America/New_York' };
await addMember('mixed', NEW_YORK, {
  'tmdb-1': '2026-12-25',
  'tmdb-2': '2027-03-05',
  'tmdb-3': '2026-12-25',
  'tmdb-4': '2026-12-25',
  'tmdb-5': '2026-12-26',
  'tmdb-6': '2027-06-01',
  'tmdb-7-archived': '2026-12-25',
  'manual-8': '2026-12-31',
});
await members.doc('mixed').collection('viewings').doc('a').set({
  movieKey: 'tmdb-3',
  status: 'SEEN',
  showtimeAt: 0,
});
await members
  .doc('mixed')
  .collection('viewings')
  .doc('b')
  .set({ movieKey: 'tmdb-4', status: 'PLANNED', showtimeAt: NOW + 48 * HOUR });
await addMember('nothing', NEW_YORK, { 'manual-1': '2027-05-01' });
await addMember('one', NEW_YORK, { 'manual-1': '2026-12-25' });
await addMember(
  'west',
  { isOn: true, timeZone: 'America/Los_Angeles' },
  {
    'manual-1': '2026-12-25',
  },
);
await addMember(
  'off',
  { isOn: false, timeZone: 'America/New_York' },
  {
    'manual-1': '2026-12-25',
  },
);
await addMember('unanswered', null, { 'manual-1': '2026-12-25' });
await addMember('broken', NEW_YORK, { 'manual-1': '2026-12-25' });
await addMember('capped', NEW_YORK, { 'manual-1': '2026-12-25' });
await addMember('gone-device', NEW_YORK, { 'manual-1': '2026-12-25' });
await addMember('no-count', NEW_YORK, { 'manual-1': '2026-12-25' });
await addMember('refused', NEW_YORK, { 'manual-1': '2026-12-25' });
// The same movie on many lists is asked for once a run.
const SHARERS = Array.from({ length: 12 }, (_, index) => `sharer-${index}`);
await Promise.all(
  SHARERS.map((uid) => addMember(uid, NEW_YORK, { 'tmdb-9': '2027-02-05' })),
);
// The first two holders' own lookups fail while the others wait: only those two go without.
const LATE = Array.from({ length: 24 }, (_, index) => `late-${index}`);
await Promise.all(
  LATE.map((uid) => addMember(uid, NEW_YORK, { 'tmdb-10': '2026-12-31' })),
);
await addMember('no-device', NEW_YORK, { 'manual-1': '2026-12-25' });

const sent: OpeningNotice[] = [];
const asked: string[] = [];
const getTold = () =>
  sent
    .map(({ uid }) => uid)
    .filter((uid) => !uid.includes('late-'))
    .sort();
const deps: Parameters<typeof runOpeningNotice>[1] = {
  send: async (notice) => {
    if (notice.uid === 'broken') throw new Error('push service down');
    const result = {
      devices: 0,
      reached: 0,
      isFailure: false,
      quiet: 0,
      capped: 0,
      unread: 0,
    };
    if (notice.uid === 'capped') return { ...result, capped: 1 };
    if (notice.uid === 'no-count') return { ...result, unread: 1 };
    if (notice.uid === 'no-device') return result;
    if (notice.uid === 'gone-device') return { ...result, devices: 1 };
    if (notice.uid === 'refused')
      return { ...result, devices: 1, isFailure: true };
    sent.push(notice);
    return { ...result, devices: 1, reached: 1 };
  },
  lookUp: async (uid, movieKey) => {
    asked.push(movieKey);
    if (movieKey === 'tmdb-10') {
      const turn = asked.filter((key) => key === movieKey).length;
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (turn <= 2) throw new Error(`${uid} used their lookups`);
      return {
        title: movieKey,
        releaseDate: day('2027-03-05'),
        posterUrl: null,
        runtimeMinutes: null,
        contentRating: null,
      };
    }
    if (movieKey === 'tmdb-6') throw new Error('movie service down');
    const moved: Record<string, string> = {
      'tmdb-1': '2026-12-25',
      'tmdb-2': '2026-12-30',
      'tmdb-3': '2026-12-25',
      'tmdb-4': '2026-12-25',
      'tmdb-5': '2027-01-08',
      'tmdb-9': '2027-02-05',
    };
    return {
      title: movieKey,
      releaseDate: day(moved[movieKey]),
      posterUrl: null,
      runtimeMinutes: null,
      contentRating: null,
    };
  },
};
const readRecord = async (uid: string) =>
  (
    await members.doc(uid).collection('openingNotices').doc('latest').get()
  ).data() as OpeningNoticeRecord | undefined;

await runOpeningNotice(functionsDb, deps, NOW - 24 * HOUR);
assert.deepEqual(asked, []);
await runOpeningNotice(functionsDb, deps, NOW);
assert.deepEqual(getTold(), ['mixed', 'one']);

const countAsks = (movieKey: string) =>
  asked.filter((key) => key === movieKey).length;
assert.equal(countAsks('tmdb-9'), 1);
assert.equal((await readRecord('sharer-11'))?.outcome, 'nothing');
const lateRecords = await Promise.all(LATE.map(readRecord));
assert.equal(countAsks('tmdb-10'), 3);
assert.equal(lateRecords.filter((late) => late?.failedLookups === 1).length, 2);
assert.equal(
  lateRecords.filter((late) => late?.outcome === 'nothing').length,
  LATE.length - 2,
);
assert.equal((await readRecord('refused'))?.outcome, 'failed');
assert.equal((await readRecord('no-count'))?.outcome, 'failed');
assert.equal((await readRecord('gone-device'))?.outcome, 'noDevice');

const mixed = sent.find(({ uid }) => uid === 'mixed');
assert.equal(mixed?.title, 'Opening soon');
assert.equal(mixed?.body, 'tmdb-1, tmdb-2 and 1 more');
assert.ok(
  mixed?.link.endsWith(
    '/a-list?tab=watchlist&movies=tmdb-1,tmdb-2,manual-8&week=2026-12-25',
  ),
);
assert.equal(sent.find(({ uid }) => uid === 'one')?.title, 'Opening Friday');

const record = await readRecord('mixed');
assert.equal(record?.outcome, 'sent');
assert.equal(record?.failedLookups, 1);
assert.equal(record?.otherCount, 1);
assert.deepEqual(
  Object.fromEntries(
    (record?.movies ?? []).map(({ movieKey, verdict }) => [movieKey, verdict]),
  ),
  {
    'tmdb-1': 'told',
    'tmdb-2': 'told',
    'manual-8': 'told',
    'tmdb-3': 'seen',
    'tmdb-4': 'planned',
    'tmdb-5': 'movedOut',
    'tmdb-7-archived': 'archived',
  },
);
const refreshed = await members
  .doc('mixed')
  .collection('watchlist')
  .doc('tmdb-5')
  .get();
assert.equal(refreshed.get('movie.releaseDate'), day('2027-01-08'));

// Two overlapping runs, then a later one in the same hour: one notification.
await addMember('twice', NEW_YORK, { 'manual-1': '2026-12-25' });
await Promise.all([
  runOpeningNotice(functionsDb, deps, NOW),
  runOpeningNotice(functionsDb, deps, NOW),
]);
await runOpeningNotice(functionsDb, deps, NOW + 30 * 60_000);
assert.deepEqual(getTold(), ['mixed', 'one', 'twice']);

// A service that is down is given up on, not asked once per holder.
const downAsks: string[] = [];
await Promise.all(
  LATE.map((uid) =>
    addMember(`down-${uid}`, NEW_YORK, { 'tmdb-11': '2026-12-31' }),
  ),
);
await runOpeningNotice(
  functionsDb,
  {
    send: deps.send,
    lookUp: async (_, movieKey) => {
      downAsks.push(movieKey);
      throw new Error('movie service down');
    },
  },
  NOW,
);
assert.equal(downAsks.filter((key) => key === 'tmdb-11').length, 5);
assert.equal((await readRecord('down-late-9'))?.outcome, 'sent');

assert.equal((await readRecord('nothing'))?.outcome, 'nothing');
assert.equal((await readRecord('broken'))?.outcome, 'failed');
assert.equal((await readRecord('capped'))?.outcome, 'held');
assert.equal((await readRecord('no-device'))?.outcome, 'noDevice');
assert.equal(await readRecord('west'), undefined);
assert.equal(await readRecord('off'), undefined);
assert.equal(await readRecord('unanswered'), undefined);

// Los Angeles gets its own Thursday morning, and nobody else a second one; the next week starts over.
await runOpeningNotice(functionsDb, deps, NOW + 3 * HOUR);
assert.deepEqual(getTold(), ['mixed', 'one', 'twice', 'west']);
await runOpeningNotice(functionsDb, deps, NOW + 7 * 24 * HOUR);
assert.equal((await readRecord('one'))?.outcome, 'nothing');
assert.equal((await readRecord('one'))?.week, '2027-01-01');

console.log('A-List opening notice runs: all checks passed');
process.exit(0);
