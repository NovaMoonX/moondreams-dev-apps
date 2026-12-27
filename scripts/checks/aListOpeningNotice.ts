import assert from 'node:assert/strict';

import {
  DAY_MS,
  MAX_LINKED_MOVIES,
  MAX_LOOKUPS,
  getNoticeLink,
  getNoticeMessage,
  getNoticeWeek,
  isInWeek,
  judgeMovies,
  pickLookups,
  type NoticeMovie,
} from '../../functions/src/apps/a-list/openingNotice.ts';
import {
  getLinkedMovieKeys,
  hasMovedOut,
} from '../../src/apps/a-list/utils/openingLink.ts';
import { readPushMessage } from '../../src/lib/notifications/pushMessage.ts';

const day = (text: string) => Date.parse(`${text}T00:00:00Z`);
const movie = (
  title: string,
  releaseDate: string | null,
  extra: Partial<NoticeMovie> = {},
): NoticeMovie => ({
  movieKey: `tmdb-${title}`,
  title,
  releaseDate: releaseDate === null ? null : day(releaseDate),
  priority: 'WANT_TO_SEE',
  isArchived: false,
  ...extra,
});

// 2026-12-24 is a Thursday. The week is the seven days from the next day, across a year's end, and only in the 10 AM hour.
const found = getNoticeWeek({ date: '2026-12-24', hour: 10 });
assert.ok(found);
const week = found;
assert.equal(week.week, '2026-12-25');
assert.equal(week.until - week.from, 7 * DAY_MS);
assert.equal(isInWeek(day('2026-12-25'), week), true);
assert.equal(isInWeek(day('2026-12-31'), week), true);
assert.equal(isInWeek(day('2027-01-01'), week), false);
assert.equal(isInWeek(day('2026-12-24'), week), false);
assert.equal(isInWeek(null, week), false);
assert.equal(getNoticeWeek({ date: '2026-12-24', hour: 9 }), null);
assert.equal(getNoticeWeek({ date: '2026-12-24', hour: 11 }), null);
assert.equal(getNoticeWeek({ date: '2026-12-25', hour: 10 }), null);

const judge = (
  movies: NoticeMovie[],
  {
    seen = [],
    planned = [],
    previous = movies,
  }: { seen?: string[]; planned?: string[]; previous?: NoticeMovie[] } = {},
) =>
  judgeMovies(
    movies,
    new Map(previous.map((item) => [item.movieKey, item.releaseDate])),
    {
      seen: new Set(seen.map((title) => `tmdb-${title}`)),
      planned: new Set(planned.map((title) => `tmdb-${title}`)),
    },
    week,
  );
const tell = (movies: NoticeMovie[]) =>
  getNoticeMessage(judge(movies).filter(({ verdict }) => verdict === 'told'));

// Each reason a movie is left out, and the ones told about first.
const judged = judge(
  [
    movie('Seen', '2026-12-25'),
    movie('Planned', '2026-12-25'),
    movie('Archived', '2026-12-25', { isArchived: true }),
    movie('Moved', '2027-01-08'),
    movie('Later', '2027-02-05'),
    movie('Told', '2026-12-25'),
  ],
  {
    seen: ['Seen'],
    planned: ['Planned'],
    previous: [
      movie('Moved', '2026-12-25'),
      movie('Later', '2027-02-05'),
      movie('Told', '2027-03-05'),
    ],
  },
);
assert.equal(judged[0].title, 'Told');
assert.deepEqual(
  Object.fromEntries(judged.map(({ title, verdict }) => [title, verdict])),
  {
    Told: 'told',
    Seen: 'seen',
    Planned: 'planned',
    Archived: 'archived',
    Moved: 'movedOut',
  },
);

// One day is named; several days never are; two titles at most, by priority then date.
assert.equal(tell([]), null);
assert.deepEqual(tell([movie('A', '2026-12-25')]), {
  title: 'Opening Friday',
  body: 'A',
});
assert.deepEqual(tell([movie('A', '2026-12-30')]), {
  title: 'Opening Wednesday',
  body: 'A',
});
assert.deepEqual(tell([movie('A', '2026-12-25'), movie('B', '2026-12-25')]), {
  title: 'Opening Friday',
  body: 'A and B',
});
assert.deepEqual(tell([movie('A', '2026-12-25'), movie('B', '2026-12-30')]), {
  title: 'Opening soon',
  body: 'A, B',
});
assert.deepEqual(
  tell([
    movie('A', '2026-12-25'),
    movie('B', '2026-12-26'),
    movie('C', '2026-12-30', { priority: 'MUST_SEE' }),
    movie('D', '2026-12-25', { priority: 'IF_I_HAVE_TIME' }),
  ]),
  { title: 'Opening soon', body: 'C, A and 2 more' },
);
const long = tell(
  Array.from({ length: 60 }, (_, index) =>
    movie(`${index} ${'Very long title '.repeat(8)}`, '2026-12-25'),
  ),
);
assert.ok(long && long.body.length < 110 && long.body.endsWith('and 58 more'));

// The link reads back as the same movies, is capped, and says which have moved since.
const many = judge(
  Array.from({ length: 60 }, (_, index) => movie(`${index}`, '2026-12-25')),
);
const link = getNoticeLink(many, week);
const params = new URL(link, 'https://example.com').searchParams;
assert.deepEqual(
  getLinkedMovieKeys(params),
  many.slice(0, MAX_LINKED_MOVIES).map(({ movieKey }) => movieKey),
);
assert.ok(link.length < 2000);
assert.deepEqual(getLinkedMovieKeys(new URLSearchParams('movies=a,,a,b')), [
  'a',
  'b',
]);
const linkedWeek = params.get('week');
assert.equal(hasMovedOut(day('2026-12-31'), linkedWeek), false);
assert.equal(hasMovedOut(day('2027-01-08'), linkedWeek), true);
assert.equal(hasMovedOut(null, linkedWeek), true);
assert.equal(hasMovedOut(day('2027-01-08'), null), false);
assert.equal(hasMovedOut(day('2027-01-08'), 'nonsense'), false);

// Lookups: never archived or already open ones, nearest first, undated last, capped.
assert.deepEqual(
  pickLookups(
    [
      movie('Undated', null),
      movie('Open', '2026-12-18'),
      movie('Far', '2027-06-01'),
      movie('Near', '2026-12-25'),
      movie('Gone', '2026-12-25', { isArchived: true }),
    ],
    week,
  ).map(({ title }) => title),
  ['Near', 'Far', 'Undated'],
);
assert.equal(
  pickLookups(
    Array.from({ length: 90 }, (_, index) => movie(`${index}`, '2027-01-01')),
    week,
  ).length,
  MAX_LOOKUPS,
);

// What the messaging worker posts to an open page: only its own messages, only to this site's pages.
const origin = 'https://example.com';
const posted = {
  isFirebaseMessaging: true,
  messageType: 'notification-clicked',
  notification: { title: 'Opening soon', body: 'A, B' },
  fcmOptions: { link: `${origin}${link}` },
};
assert.deepEqual(readPushMessage(posted, origin), {
  kind: 'tapped',
  title: 'Opening soon',
  body: 'A, B',
  path: link,
  isShownInPage: false,
});
assert.equal(
  readPushMessage(
    { ...posted, messageType: 'push-received', data: { showInPage: 'true' } },
    origin,
  )?.isShownInPage,
  true,
);
assert.equal(
  readPushMessage({ ...posted, isFirebaseMessaging: undefined }, origin),
  null,
);
assert.equal(
  readPushMessage(
    { ...posted, fcmOptions: { link: 'https://elsewhere.com/x' } },
    origin,
  ),
  null,
);
assert.equal(readPushMessage({ ...posted, fcmOptions: {} }, origin), null);
assert.equal(readPushMessage('hello', origin), null);

console.log('A-List opening notice: all checks passed');
