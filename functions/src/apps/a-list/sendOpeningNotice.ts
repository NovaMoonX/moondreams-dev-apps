import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { getLocalClock } from '../../notifications/localClock.js';
import {
  sendBudgetedPush,
  type BudgetedPushResult,
} from '../../notifications/sendBudgetedPush.js';
import { toAppUrl } from '../../notifications/sendPush.js';
import { lookUpMovie } from './movieLookup.js';
import {
  OMDB_API_KEY,
  resolveMovieKey,
  TMDB_API_KEY,
} from './movieProvider.js';
import {
  getNoticeLink,
  getNoticeMessage,
  getNoticeWeek,
  isInWeek,
  judgeMovies,
  pickLookups,
  type JudgedMovie,
  type MovieHistory,
  type NoticeMovie,
  type NoticeWeek,
} from './openingNotice.js';
import type { MovieSnapshot } from './types.js';

if (getApps().length === 0) {
  initializeApp();
}

const APP_ID = 'a-list';
const LOOKUP_BATCH = 5;
const MEMBER_BATCH = 10;
const KEYS_PER_QUERY = 30;

export type NoticeOutcome =
  'nothing' | 'sending' | 'sent' | 'noDevice' | 'held' | 'failed';

/** What the last run decided for one person: it stamps the week, and debug viewers read it. */
export interface OpeningNoticeRecord {
  week: string;
  zone: string | null;
  decidedAt: number;
  outcome: NoticeOutcome;
  title: string | null;
  body: string | null;
  link: string | null;
  movies: JudgedMovie[];
  /** On the active or archived list but not opening in the week. */
  otherCount: number;
  /** Movies whose dates couldn't be asked for, so the stored one was used. */
  failedLookups: number;
}

export interface OpeningNotice {
  uid: string;
  zone: string | null;
  title: string;
  body: string;
  link: string;
}

export interface OpeningNoticeDeps {
  send: (notice: OpeningNotice) => Promise<BudgetedPushResult>;
  lookUp: (uid: string, movieKey: string) => Promise<MovieSnapshot | null>;
}

const getMemberRef = (firestore: Firestore, uid: string) =>
  firestore.doc(`apps/${APP_ID}/memberships/${uid}`);

const getRecordRef = (firestore: Firestore, uid: string) =>
  getMemberRef(firestore, uid).collection('openingNotices').doc('latest');

const isSameMovie = (stored: MovieSnapshot, fresh: MovieSnapshot) =>
  (
    [
      'title',
      'releaseDate',
      'posterUrl',
      'runtimeMinutes',
      'contentRating',
    ] as const
  ).every((field) => (stored[field] ?? null) === (fresh[field] ?? null));

const toBatches = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );

/** Asks the movie service for dates again, saves what changed on the watchlist and hands back the movies as they now are. A failed lookup keeps the stored date. */
async function refreshMovies(
  firestore: Firestore,
  uid: string,
  stored: Map<string, MovieSnapshot>,
  movies: NoticeMovie[],
  week: NoticeWeek,
  lookUp: OpeningNoticeDeps['lookUp'],
) {
  const asked = pickLookups(movies, week).filter((movie) => {
    const provider = resolveMovieKey(movie.movieKey)?.provider;
    // A limited provider is asked only about the week itself, so the notice spends as few of the person's searches as it can.
    return (
      provider !== undefined &&
      (!provider.isBudgeted || isInWeek(movie.releaseDate, week))
    );
  });

  const refreshOne = async ({ movieKey }: NoticeMovie) => {
    try {
      const fresh = await lookUp(uid, movieKey);
      const known = stored.get(movieKey);
      if (!fresh || !known || isSameMovie(known, fresh)) return null;
      await getMemberRef(firestore, uid)
        .collection('watchlist')
        .doc(movieKey)
        .update({
          movie: {
            title: fresh.title,
            releaseDate: fresh.releaseDate ?? null,
            posterUrl: fresh.posterUrl ?? null,
            runtimeMinutes: fresh.runtimeMinutes ?? null,
            contentRating: fresh.contentRating ?? null,
          },
          lastEditedAt: Date.now(),
        });
      return { movieKey, movie: fresh };
    } catch (error) {
      logger.warn('A-List opening notice: a date was not refreshed', {
        uid,
        movieKey,
        error: error instanceof Error ? error.message : String(error),
      });
      return 'failed' as const;
    }
  };

  const results = await toBatches(asked, LOOKUP_BATCH).reduce(
    async (previous, batch) => [
      ...(await previous),
      ...(await Promise.all(batch.map(refreshOne))),
    ],
    Promise.resolve([] as Awaited<ReturnType<typeof refreshOne>>[]),
  );
  const changed = new Map(
    results.flatMap((result) =>
      result !== null && result !== 'failed'
        ? [[result.movieKey, result.movie] as const]
        : [],
    ),
  );
  return {
    movies: movies.map((movie) => {
      const fresh = changed.get(movie.movieKey);
      return fresh
        ? {
            ...movie,
            title: fresh.title,
            releaseDate: fresh.releaseDate ?? null,
          }
        : movie;
    }),
    failedLookups: results.filter((result) => result === 'failed').length,
  };
}

async function readHistory(
  firestore: Firestore,
  uid: string,
  movieKeys: string[],
  now: number,
): Promise<MovieHistory> {
  const snapshots = await Promise.all(
    toBatches(movieKeys, KEYS_PER_QUERY).map((keys) =>
      getMemberRef(firestore, uid)
        .collection('viewings')
        .where('movieKey', 'in', keys)
        .get(),
    ),
  );
  const viewings = snapshots.flatMap((snapshot) => snapshot.docs);
  const getKeys = (
    isCounted: (viewing: (typeof viewings)[number]) => boolean,
  ) =>
    new Set(
      viewings
        .filter(isCounted)
        .map((viewing) => viewing.get('movieKey') as string),
    );
  return {
    seen: getKeys((viewing) => viewing.get('status') === 'SEEN'),
    planned: getKeys(
      (viewing) =>
        viewing.get('status') === 'PLANNED' &&
        (viewing.get('showtimeAt') as number) >= now,
    ),
  };
}

/** Takes the week for a person inside a transaction, so overlapping runs send one: it is written before the push, which makes a failed send a skipped week rather than a doubled one. */
const claimWeek = (
  firestore: Firestore,
  uid: string,
  record: OpeningNoticeRecord,
) =>
  firestore.runTransaction(async (transaction) => {
    const ref = getRecordRef(firestore, uid);
    const snapshot = await transaction.get(ref);
    if (snapshot.get('week') === record.week) return false;
    transaction.set(ref, record);
    return true;
  });

const MAX_FAILED_ASKS = 5;

/** Asks for each movie once a run, however many people have it on their list. A failed ask speaks only for its asker: anyone waiting on it asks with their own allowance, until enough have failed to say the service is down. */
const shareLookups = (
  lookUp: OpeningNoticeDeps['lookUp'],
): OpeningNoticeDeps['lookUp'] => {
  const asked = new Map<string, ReturnType<OpeningNoticeDeps['lookUp']>>();
  const failures = new Map<string, number>();
  const share: OpeningNoticeDeps['lookUp'] = (uid, movieKey) => {
    const known = asked.get(movieKey);
    if (known) {
      return known.catch((error) => {
        if ((failures.get(movieKey) ?? 0) >= MAX_FAILED_ASKS) throw error;
        return share(uid, movieKey);
      });
    }
    const lookup = lookUp(uid, movieKey);
    asked.set(movieKey, lookup);
    lookup.catch(() => {
      const count = (failures.get(movieKey) ?? 0) + 1;
      failures.set(movieKey, count);
      if (count < MAX_FAILED_ASKS) asked.delete(movieKey);
    });
    return lookup;
  };
  return share;
};

const getOutcome = (result: BudgetedPushResult): NoticeOutcome => {
  if (result.quiet + result.capped > 0) return 'held';
  if (result.reached > 0) return 'sent';
  return result.isFailure || result.unread > 0 ? 'failed' : 'noDevice';
};

async function noticeOnePerson(
  firestore: Firestore,
  uid: string,
  zone: string | null,
  now: number,
  { send, lookUp }: OpeningNoticeDeps,
): Promise<NoticeOutcome | null> {
  const week = getNoticeWeek(getLocalClock(now, zone));
  if (week === null) return null;
  const last = await getRecordRef(firestore, uid).get();
  if (last.get('week') === week.week) return null;

  const watchlist = await getMemberRef(firestore, uid)
    .collection('watchlist')
    .get();
  const stored = new Map(
    watchlist.docs.map((item) => [item.id, item.get('movie') as MovieSnapshot]),
  );
  const listed: NoticeMovie[] = watchlist.docs.map((item) => ({
    movieKey: item.id,
    title: (item.get('movie.title') as string | undefined) ?? '',
    releaseDate: (item.get('movie.releaseDate') as number | undefined) ?? null,
    priority: (item.get('priority') as string | undefined) ?? '',
    isArchived: (item.get('archivedAt') ?? null) !== null,
  }));
  const { movies, failedLookups } = await refreshMovies(
    firestore,
    uid,
    stored,
    listed,
    week,
    lookUp,
  );
  const history = await readHistory(
    firestore,
    uid,
    movies
      .filter((movie) => isInWeek(movie.releaseDate, week))
      .map((movie) => movie.movieKey),
    now,
  );
  const judged = judgeMovies(
    movies,
    new Map(listed.map((movie) => [movie.movieKey, movie.releaseDate])),
    history,
    week,
  );
  const told = judged.filter((movie) => movie.verdict === 'told');
  const message = getNoticeMessage(told);
  const path = message === null ? null : getNoticeLink(told, week);
  const link = path === null ? null : (toAppUrl(path) ?? path);

  const isClaimed = await claimWeek(firestore, uid, {
    week: week.week,
    zone,
    decidedAt: now,
    outcome: message === null ? 'nothing' : 'sending',
    title: message?.title ?? null,
    body: message?.body ?? null,
    link,
    movies: judged,
    otherCount: movies.length - judged.length,
    failedLookups,
  });
  if (!isClaimed) return null;
  if (message === null || link === null) return 'nothing';

  const settle = (outcome: NoticeOutcome) =>
    getRecordRef(firestore, uid).update({ outcome });
  try {
    const outcome = getOutcome(await send({ uid, zone, ...message, link }));
    await settle(outcome);
    return outcome;
  } catch (error) {
    await settle('failed');
    throw error;
  }
}

/** Tells each person who asked, once a week on Thursday morning by their own clock, which unseen and unplanned watchlist movies open in the seven days from Friday; nothing opening sends nothing. The sender and the lookup are injected so a run can be rehearsed. */
export async function runOpeningNotice(
  firestore: Firestore,
  deps: OpeningNoticeDeps,
  now = Date.now(),
) {
  const members = await firestore
    .collection(`apps/${APP_ID}/memberships`)
    .where('openingAlerts.isOn', '==', true)
    .get();
  const shared = { ...deps, lookUp: shareLookups(deps.lookUp) };
  const noticeMember = async (member: (typeof members.docs)[number]) => {
    const zone =
      (member.get('openingAlerts.timeZone') as string | undefined) ?? null;
    try {
      return await noticeOnePerson(firestore, member.id, zone, now, shared);
    } catch (error) {
      logger.error('A-List opening notice failed for one person', {
        uid: member.id,
        error: error instanceof Error ? error.message : String(error),
      });
      return 'failed' as const;
    }
  };
  const outcomes = await toBatches(members.docs, MEMBER_BATCH).reduce(
    async (previous, batch) => [
      ...(await previous),
      ...(await Promise.all(batch.map(noticeMember))),
    ],
    Promise.resolve([] as Awaited<ReturnType<typeof noticeMember>>[]),
  );
  const count = (outcome: NoticeOutcome) =>
    outcomes.filter((entry) => entry === outcome).length;
  return {
    checked: members.size,
    sent: count('sent'),
    nothing: count('nothing'),
    failed: count('failed'),
  };
}

/** Sent on Thursday about the week that starts on Friday, so it lasts through the weekend. */
const NOTICE_USEFUL_FOR_MS = 3 * 24 * 60 * 60 * 1000;

export const sendOpeningNotice = onSchedule(
  {
    // Thursday 10 AM falls between Wednesday 20:00 and Thursday 23:00 UTC, whatever the zone.
    schedule: '*/30 * * * 3,4',
    timeZone: 'Etc/UTC',
    timeoutSeconds: 540,
    secrets: [OMDB_API_KEY, TMDB_API_KEY],
  },
  async () => {
    const firestore = getFirestore();
    const messaging = getMessaging();
    const now = Date.now();
    const run = await runOpeningNotice(
      firestore,
      {
        lookUp: lookUpMovie,
        send: ({ uid, zone, title, body, link }) =>
          sendBudgetedPush(firestore, messaging, {
            appId: APP_ID,
            uids: [uid],
            content: {
              title,
              body,
              url: link,
              usefulForMs: NOTICE_USEFUL_FOR_MS,
              isShownInPage: true,
            },
            zone,
            now,
          }),
      },
      now,
    );
    logger.info('A-List opening notices', run);
  },
);

export default sendOpeningNotice;
