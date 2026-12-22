import { Timestamp } from 'firebase-admin/firestore';

import {
  EMAIL_EVENT_KEEP_DAYS,
  EMAIL_TICKETS_GATE_ID,
  FRIEND_DAY_STARS_GATE_ID,
} from '../../src/apps/a-list/constants.ts';
import type {
  AListEmailEvent,
  Ticket,
  Viewing,
} from '../../src/apps/a-list/types.ts';
import {
  EMPTY_SEED_RESULT,
  FIXTURE_USERS,
  type SeedContext,
  type SeedResult,
} from './types.ts';

const DAY_MS = 86_400_000;

/** UTC midnight of the calendar day `daysAgo` days before `now`: a date-only value. */
function getDayUtc(now: number, daysAgo: number) {
  const date = new Date(now - daysAgo * DAY_MS);
  const result = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
  );
  return result;
}

/** UTC midnight of the calendar day `daysAhead` days after `now`. */
function getDayUtcAhead(now: number, daysAhead: number) {
  return getDayUtc(now, -daysAhead);
}

function movie(
  title: string,
  releaseDate: number | null,
  runtimeMinutes: number | null,
  contentRating: string | null,
  posterUrl: string | null = null,
) {
  return { title, releaseDate, posterUrl, runtimeMinutes, contentRating };
}

// Keys and snapshots match the emulator's OMDb fixture catalog, so a seeded movie and a
// searched one are the same movie; one `tmdb-` key (already released, so never refreshed)
// covers the TMDB key shape. Posters are null so seeds work offline.
function getWatchlistFixtures(now: number) {
  return [
    {
      movieKey: 'imdb-tt99000001',
      movie: movie('Starlight Harbor', getDayUtcAhead(now, 3), 118, 'PG-13'),
      priority: 'MUST_SEE',
      preferredFormat: 'IMAX',
    },
    {
      movieKey: 'imdb-tt15239678',
      movie: movie('Dune: Part Two', Date.UTC(2024, 2, 1), 166, 'PG-13'),
      priority: 'MUST_SEE',
      preferredFormat: 'DOLBY_CINEMA',
    },
    {
      movieKey: 'imdb-tt99000003',
      movie: movie('Galaxy Drift', getDayUtcAhead(now, 24), 142, 'PG-13'),
      priority: 'WANT_TO_SEE',
      preferredFormat: null,
    },
    {
      movieKey: 'imdb-tt99000004',
      movie: movie('Midnight Matinee', null, null, null),
      priority: 'WANT_TO_SEE',
      preferredFormat: null,
    },
    {
      movieKey: 'manual-seed-0001-hometown',
      movie: movie(
        'Hometown Film Fest Shorts',
        getDayUtcAhead(now, 12),
        null,
        null,
      ),
      priority: 'IF_I_HAVE_TIME',
      preferredFormat: null,
    },
    // Unplanned releases: the Calendar marks their days (one on a planned day, two sharing one).
    {
      movieKey: 'manual-seed-0002-paper-moons',
      movie: movie('Paper Moons', getDayUtcAhead(now, 4), 101, 'PG'),
      priority: 'WANT_TO_SEE',
      preferredFormat: null,
    },
    {
      movieKey: 'manual-seed-0003-the-long-reel',
      movie: movie('The Long Reel', getDayUtcAhead(now, 10), 128, 'PG-13'),
      priority: 'MUST_SEE',
      preferredFormat: null,
    },
    {
      movieKey: 'manual-seed-0004-quiet-coast',
      movie: movie('Quiet Coast', getDayUtcAhead(now, 10), 97, 'R'),
      priority: 'IF_I_HAVE_TIME',
      preferredFormat: null,
    },
    {
      movieKey: 'imdb-tt0133093',
      movie: movie('The Matrix', Date.UTC(1999, 2, 31), 136, 'R'),
      priority: 'IF_I_HAVE_TIME',
      preferredFormat: 'LASER',
    },
    {
      movieKey: 'tmdb-438631',
      movie: movie('Dune', Date.UTC(2021, 9, 22), 155, 'PG-13'),
      priority: 'WANT_TO_SEE',
      preferredFormat: null,
    },
    {
      movieKey: 'imdb-tt99000005',
      movie: movie('Winter Lanterns', getDayUtcAhead(now, -40), 104, 'PG'),
      priority: 'WANT_TO_SEE',
      preferredFormat: null,
      archivedAt: now - 3 * DAY_MS,
      archiveReason: 'No longer in theaters',
    },
  ];
}

const PREVIEWS_MINUTES = 20;
const TRAILER_REMINDER_DELAY_MINUTES = 5;
const PREVIEWS_VIEWING_ID = 'seed-viewing-previews';
const PREVIEWS_REMINDER_ID = 'seed-a-list-trailer-reminder';
const DEFAULT_RUNTIME = 120;

const SEED_TIMEZONE = 'America/Los_Angeles';

/** Wall-clock fields of an instant in `timeZone`. */
function readWallClock(epoch: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(epoch));
  const read = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
  };
}

/** A Los Angeles wall time on the LA calendar day `daysFromNow` days from LA's today, DST included. */
export function getShowtime(
  now: number,
  daysFromNow: number,
  hour = 19,
  minute = 0,
) {
  const today = readWallClock(now, SEED_TIMEZONE);
  const target = new Date(
    Date.UTC(
      today.year,
      today.month - 1,
      today.day + daysFromNow,
      hour,
      minute,
    ),
  );
  const wallAsUtc = target.getTime();
  const offsetOf = (epoch: number) => {
    const wall = readWallClock(epoch, SEED_TIMEZONE);
    return (
      Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute) -
      epoch
    );
  };
  const firstGuess = wallAsUtc - offsetOf(wallAsUtc);
  const result = wallAsUtc - offsetOf(firstGuess);
  return result;
}

// The spec's Standard example, a premium ticket with its standard price, and an all-in total.
const SEED_RATINGS: Record<string, number> = {
  'seed-viewing-matrix': 3.5,
  'seed-viewing-dune-1': 5,
  'seed-viewing-dune-2': 5,
};

const SEED_THEATRES = [
  {
    theatreId: '2078',
    name: 'AMC Dine-In Mission Valley 20',
    addressLine: '5000 Metcalf Ave',
    city: 'Overland Park',
    state: 'KS',
    postalCode: '66202',
    latitude: 38.99,
    longitude: -94.66,
    timeZone: 'America/Chicago',
  },
  {
    theatreId: '2105',
    name: 'AMC Town Center 20',
    addressLine: '4701 Town Center Dr',
    city: 'Leawood',
    state: 'KS',
    postalCode: '66211',
    latitude: 38.9,
    longitude: -94.62,
    timeZone: 'America/Chicago',
  },
  {
    theatreId: 'manual-seed-theatre-southlake',
    name: 'AMC Southlake 24',
    addressLine: null,
    city: null,
    state: null,
    postalCode: null,
    latitude: null,
    longitude: null,
    timeZone: null,
  },
];

function toTheatreSnapshot({
  theatreId,
  name,
  city,
  state,
  timeZone,
}: (typeof SEED_THEATRES)[number]) {
  return { theatreId, name, city, state, timeZone };
}

// Viewings not listed here have no theater, like the ones written before theaters existed.
const SEED_VIEWING_THEATRES: Record<string, number> = {
  'seed-viewing-matrix': 0,
  'seed-viewing-dune-1': 0,
  'seed-viewing-dune-2': 1,
  'seed-viewing-late': 2,
  'seed-viewing-starlight': 0,
  'seed-viewing-galaxy': 1,
};

// A showing picked from AMC's list and not yet bought, so the Buy tickets path has something to open.
const SEED_PURCHASES: Record<string, object> = {
  'seed-viewing-starlight': {
    showtimeId: 'seed-showtime-starlight',
    format: 'IMAX',
    priceCents: 2149,
    standardPriceCents: 1489,
    taxCents: 182,
    purchaseUrl: 'https://www.amctheatres.com/order/seed/starlight',
    isDiscountDay: false,
    startedAt: null,
  },
};

const SEED_TICKETS: Record<string, Ticket> = {
  'seed-viewing-matrix': {
    entryMode: 'ITEMIZED',
    format: 'STANDARD',
    priceCents: 1556,
    standardPriceCents: null,
    feeAvoidedCents: 0,
    taxRate: 0.081,
    taxCents: 126,
    taxChoice: null,
    totalCents: 1682,
  },
  'seed-viewing-dune-1': {
    entryMode: 'ITEMIZED',
    format: 'DOLBY_CINEMA',
    priceCents: 1999,
    standardPriceCents: 1449,
    feeAvoidedCents: 150,
    taxRate: 0.075,
    taxCents: 150,
    taxChoice: null,
    totalCents: 2299,
  },
  'seed-viewing-galaxy': {
    entryMode: 'ITEMIZED',
    format: 'STANDARD',
    priceCents: 1549,
    standardPriceCents: null,
    feeAvoidedCents: 150,
    taxRate: 0.0825,
    taxCents: 128,
    taxChoice: null,
    totalCents: 1827,
  },
  'seed-viewing-dayahead8-1': {
    entryMode: 'ITEMIZED',
    format: 'STANDARD',
    priceCents: 1549,
    standardPriceCents: null,
    feeAvoidedCents: 150,
    taxRate: 0.0825,
    taxCents: 128,
    taxChoice: null,
    totalCents: 1827,
  },
  'seed-viewing-day9-3': {
    entryMode: 'ALL_IN',
    format: 'IMAX',
    priceCents: 1850,
    standardPriceCents: 1400,
    feeAvoidedCents: 150,
    taxRate: 0.075,
    taxCents: 139,
    taxChoice: null,
    totalCents: 2139,
  },
};

// Showings that came from a forwarded AMC email: a new one (added) and a ticket put on one already planned (attached).
const SEED_EMAIL_VIEWINGS: Record<
  string,
  {
    amcConfirmation: string;
    amcTicketCount: number;
    emailEventId: string;
    /** When the server handled the email, which is also the showing's last edit, so Undo is still open. */
    handledHoursAgo: number;
  }
> = {
  'seed-viewing-galaxy': {
    amcConfirmation: '0195443676',
    amcTicketCount: 1,
    emailEventId: 'seed-email-added',
    handledHoursAgo: 2,
  },
  'seed-viewing-dayahead8-1': {
    amcConfirmation: '0195443701',
    amcTicketCount: 2,
    emailEventId: 'seed-email-attached',
    handledHoursAgo: 5,
  },
};

function getViewingFixtures(now: number) {
  const items = getWatchlistFixtures(now);
  const find = (movieKey: string) =>
    items.find((item) => item.movieKey === movieKey)!;
  const plan = [
    {
      id: 'seed-viewing-dune-1',
      movieKey: 'imdb-tt15239678',
      daysFromNow: -20,
    },
    { id: 'seed-viewing-matrix', movieKey: 'imdb-tt0133093', daysFromNow: -12 },
    { id: 'seed-viewing-dune-2', movieKey: 'imdb-tt15239678', daysFromNow: -6 },
    // 11 pm in Los Angeles is already the next day in UTC; it must count on the LA day.
    // Two days back so it has always ended (and is seen) whenever the seed runs.
    {
      id: 'seed-viewing-late',
      movieKey: 'imdb-tt0133093',
      daysFromNow: -2,
      hour: 23,
    },
    // Ended but never answered: the Seen prompt asks about these, oldest first.
    {
      id: 'seed-viewing-awaiting-1',
      movieKey: 'imdb-tt99000004',
      daysFromNow: -4,
      hour: 20,
      awaiting: true,
    },
    {
      id: 'seed-viewing-awaiting-2',
      movieKey: 'manual-seed-0001-hometown',
      daysFromNow: -1,
      hour: 14,
      awaiting: true,
    },
    // Starts 5 minutes after the seed runs, so the "add from trailers" strip shows (it lasts about 35 minutes).
    {
      id: PREVIEWS_VIEWING_ID,
      movieKey: 'imdb-tt99000004',
      daysFromNow: 0,
      minutesFromNow: 5,
    },
    {
      id: 'seed-viewing-starlight',
      movieKey: 'imdb-tt99000001',
      daysFromNow: 4,
    },
    { id: 'seed-viewing-galaxy', movieKey: 'imdb-tt99000003', daysFromNow: 25 },
  ];

  // One day each with two, three, four and five movies, to show every poster split, past and ahead.
  const DUNE = 'imdb-tt15239678';
  const MATRIX = 'imdb-tt0133093';
  const MIDNIGHT = 'imdb-tt99000004';
  const HOMETOWN = 'manual-seed-0001-hometown';
  const multiDays: Array<[number, string[]]> = [
    [-3, [MATRIX, DUNE]],
    [-9, [MIDNIGHT, MATRIX, DUNE]],
    [-15, [HOMETOWN, MIDNIGHT, MATRIX, DUNE]],
    [-17, [DUNE, HOMETOWN, MIDNIGHT, MATRIX, DUNE]],
    // Yesterday: six seen movies, past the four a cell can split, so the "+N" shows in the current month.
    [-1, [MATRIX, DUNE, MIDNIGHT, HOMETOWN, MATRIX, DUNE]],
    // Planned days ahead, so the current month shows a split of three and of five too.
    [8, [MATRIX, DUNE, MIDNIGHT]],
    [11, [DUNE, HOMETOWN, MIDNIGHT, MATRIX, DUNE]],
  ];
  const multiPlan = multiDays.flatMap(([daysFromNow, movieKeys]) =>
    movieKeys.map((movieKey, index) => ({
      id: `seed-viewing-day${daysFromNow < 0 ? -daysFromNow : `ahead${daysFromNow}`}-${index + 1}`,
      movieKey,
      daysFromNow,
      hour: daysFromNow === -1 ? 7 + index : 11 + index * 3,
    })),
  );

  return [...plan, ...multiPlan].map(
    ({
      id,
      movieKey,
      daysFromNow,
      hour = 19,
      minute = 0,
      minutesFromNow,
      awaiting = false,
    }: {
      id: string;
      movieKey: string;
      daysFromNow: number;
      hour?: number;
      minute?: number;
      minutesFromNow?: number;
      awaiting?: boolean;
    }) => {
      const { movie: snapshot } = find(movieKey);
      const showtimeAt =
        minutesFromNow === undefined
          ? getShowtime(now, daysFromNow, hour, minute)
          : now + minutesFromNow * 60_000;
      const endsAt =
        showtimeAt +
        (PREVIEWS_MINUTES + (snapshot.runtimeMinutes ?? DEFAULT_RUNTIME)) *
          60_000;
      // An ended showing marked `awaiting` stays planned, so the Seen prompt has something to ask about.
      const status = endsAt <= now && !awaiting ? 'SEEN' : 'PLANNED';
      const { handledHoursAgo, ...emailed } = SEED_EMAIL_VIEWINGS[id] ?? {
        handledHoursAgo: null,
        amcConfirmation: null,
        amcTicketCount: null,
        emailEventId: null,
      };
      return {
        id,
        movieKey,
        movie: snapshot,
        showtimeAt,
        endsAt,
        status,
        ticket: SEED_TICKETS[id] ?? null,
        trailerReminderId:
          id === PREVIEWS_VIEWING_ID ? PREVIEWS_REMINDER_ID : null,
        rating: status === 'SEEN' ? (SEED_RATINGS[id] ?? null) : null,
        amcRefundedOrders: null,
        ...emailed,
        ...(SEED_PURCHASES[id] ? { purchase: SEED_PURCHASES[id] } : {}),
        ...(SEED_VIEWING_THEATRES[id] === undefined
          ? {}
          : {
              theatre: toTheatreSnapshot(
                SEED_THEATRES[SEED_VIEWING_THEATRES[id]],
              ),
            }),
        createdAt: Math.min(now, showtimeAt),
        lastEditedAt:
          handledHoursAgo === null
            ? Math.min(now, showtimeAt)
            : now - handledHoursAgo * HOUR_MS,
      };
    },
  );
}

// Ids use the share alphabet (no 0, 1, i or o) and are 26 characters, like a generated one.
const SEED_SHARE_OPEN_ID = `seedshare${'2'.repeat(17)}`;
const SEED_SHARE_PIN_ID = `seedsharepass${'3'.repeat(13)}`;
const SEED_SHARE_PIN = 'K7M2';

function toSharedViewing(
  viewing: ReturnType<typeof getViewingFixtures>[number],
) {
  return {
    title: viewing.movie.title,
    posterUrl: viewing.movie.posterUrl,
    runtimeMinutes: viewing.movie.runtimeMinutes,
    contentRating: viewing.movie.contentRating,
    showtimeAt: viewing.showtimeAt,
    status: viewing.status,
    format: viewing.ticket?.format ?? null,
    theatreName: viewing.theatre?.name ?? null,
  };
}

// Friends' calendars: a live link from Jamie (added as Sam), a snapshot from Taylor (added as Anna),
// and a second snapshot from Jamie not yet added, to show "Add to Sam" when it is opened.
const SEED_FRIEND_LIVE_SHARE_ID = `seedpalsfeed${'4'.repeat(14)}`;
const SEED_FRIEND_SNAPSHOT_SHARE_ID = `seedpalssnap${'5'.repeat(14)}`;
const SEED_FRIEND_SECOND_SHARE_ID = `seedpalsmany${'6'.repeat(14)}`;
const SEED_FRIEND_LIVE_FEED_ID = `seedfeedwarm${'7'.repeat(20)}`;
const SEED_FRIEND_SNAPSHOT_FEED_ID = `seedfeedsnap${'8'.repeat(20)}`;

async function writeSeedFriendCalendars(
  context: SeedContext,
  membershipRef: FirebaseFirestore.DocumentReference,
  watchlist: ReturnType<typeof getWatchlistFixtures>,
) {
  const { now, firestore } = context;
  const movieOf = (movieKey: string) =>
    watchlist.find((item) => item.movieKey === movieKey)!.movie;
  const showing = (
    movieKey: string,
    daysFromNow: number,
    hour: number,
    minute: number,
    theatreIndex: number,
  ) => {
    const movie = movieOf(movieKey);
    return {
      title: movie.title,
      posterUrl: movie.posterUrl,
      runtimeMinutes: movie.runtimeMinutes,
      contentRating: movie.contentRating,
      showtimeAt: getShowtime(now, daysFromNow, hour, minute),
      status: 'PLANNED',
      format: null,
      theatreName: SEED_THEATRES[theatreIndex].name,
    };
  };
  const samShowings = [
    showing('imdb-tt99000001', 4, 19, 0, 0),
    showing('imdb-tt99000003', 6, 18, 45, 0),
    showing('imdb-tt0133093', 2, 20, 15, 1),
    showing('imdb-tt0133093', 0, 23, 0, 1),
    // A day the member plans other movies, so the day drawer shows a friend's different pick.
    showing('imdb-tt99000003', 8, 21, 0, 1),
  ];
  const annaShowings = [
    showing('imdb-tt99000001', 4, 21, 30, 1),
    showing('imdb-tt99000003', 6, 18, 45, 0),
  ];
  const shares = firestore
    .collection('apps')
    .doc('a-list')
    .collection('calendarShares');
  const feeds = firestore
    .collection('apps')
    .doc('a-list')
    .collection('shareFeeds');
  const createdAt = now - 2 * DAY_MS;
  const snapshotStart = getDayUtc(now, 1);
  const snapshotEnd = getDayUtcAhead(now, 14);

  await Promise.all([
    shares.doc(SEED_FRIEND_LIVE_SHARE_ID).set({
      id: SEED_FRIEND_LIVE_SHARE_ID,
      ownerUid: FIXTURE_USERS.partnerTwo.uid,
      kind: 'LIVE',
      startDate: null,
      endDate: null,
      pin: null,
      feedId: SEED_FRIEND_LIVE_FEED_ID,
      feedPin: null,
      viewings: [],
      createdAt,
      lastEditedAt: createdAt,
    }),
    feeds.doc(SEED_FRIEND_LIVE_FEED_ID).set({
      kind: 'LIVE',
      startDate: null,
      endDate: null,
      createdAt,
      viewings: samShowings,
      updatedAt: now,
    }),
    shares.doc(SEED_FRIEND_SNAPSHOT_SHARE_ID).set({
      id: SEED_FRIEND_SNAPSHOT_SHARE_ID,
      ownerUid: FIXTURE_USERS.nineLivesCaretaker.uid,
      kind: 'SNAPSHOT',
      startDate: snapshotStart,
      endDate: snapshotEnd,
      pin: null,
      feedId: SEED_FRIEND_SNAPSHOT_FEED_ID,
      feedPin: null,
      viewings: annaShowings,
      createdAt,
      lastEditedAt: createdAt,
    }),
    feeds.doc(SEED_FRIEND_SNAPSHOT_FEED_ID).set({
      kind: 'SNAPSHOT',
      startDate: snapshotStart,
      endDate: snapshotEnd,
      createdAt,
      viewings: annaShowings,
      updatedAt: createdAt,
    }),
    shares.doc(SEED_FRIEND_SECOND_SHARE_ID).set({
      id: SEED_FRIEND_SECOND_SHARE_ID,
      ownerUid: FIXTURE_USERS.partnerTwo.uid,
      kind: 'SNAPSHOT',
      startDate: snapshotStart,
      endDate: snapshotEnd,
      pin: null,
      feedId: null,
      feedPin: null,
      viewings: samShowings.slice(0, 2),
      createdAt,
      lastEditedAt: createdAt,
    }),
    ...[
      {
        id: SEED_FRIEND_LIVE_SHARE_ID,
        feedId: SEED_FRIEND_LIVE_FEED_ID,
        personName: 'Sam',
        kind: 'LIVE',
      },
      {
        id: SEED_FRIEND_SNAPSHOT_SHARE_ID,
        feedId: SEED_FRIEND_SNAPSHOT_FEED_ID,
        personName: 'Anna',
        kind: 'SNAPSHOT',
      },
    ].map((calendar) =>
      membershipRef
        .collection('sharedCalendars')
        .doc(calendar.id)
        .set({
          ...calendar,
          isShown: true,
          createdAt,
          lastEditedAt: createdAt,
        }),
    ),
  ]);
}

const SEED_EMAIL_ADDRESS =
  'amc-3f9a1c7e5b2d48a6906de1f4b7c8a253@moondreamsmail.com';
const HOUR_MS = 3_600_000;

type SeedEmailEvent = Omit<AListEmailEvent, 'expiresAt'>;

/** Alex's tickets from email: the address, a finished walk and one email of each outcome, with the showings the added and attached ones made. */
async function writeSeedEmail(
  context: SeedContext,
  membershipRef: FirebaseFirestore.DocumentReference,
  viewings: ReturnType<typeof getViewingFixtures>,
) {
  const at = (hoursAgo: number) => context.now - hoursAgo * HOUR_MS;
  const find = (id: string) => viewings.find((viewing) => viewing.id === id)!;
  const galaxy = find('seed-viewing-galaxy');
  const matrix = find('seed-viewing-dayahead8-1');
  const quietCoast = getWatchlistFixtures(context.now).find(
    (item) => item.movieKey === 'manual-seed-0004-quiet-coast',
  )!;
  const canceledShowtime = getShowtime(context.now, 14, 16, 30);
  const removedViewing: Viewing = {
    id: 'seed-viewing-email-canceled',
    movieKey: 'imdb-tt15239678',
    movie: getWatchlistFixtures(context.now)[1].movie,
    showtimeAt: canceledShowtime,
    endsAt: canceledShowtime + (PREVIEWS_MINUTES + 166) * 60_000,
    status: 'PLANNED',
    ticket: null,
    theatre: toTheatreSnapshot(SEED_THEATRES[1]),
    purchase: null,
    rating: null,
    trailerReminderId: null,
    amcConfirmation: '0195443512',
    amcTicketCount: 1,
    amcRefundedOrders: null,
    emailEventId: 'seed-email-canceled',
    createdAt: at(30),
    lastEditedAt: at(30),
  };
  const priorMatrix: Viewing = {
    ...matrix,
    status: 'PLANNED',
    theatre: matrix.theatre ?? null,
    purchase: null,
    ticket: null,
    amcConfirmation: null,
    amcTicketCount: null,
    amcRefundedOrders: null,
    emailEventId: null,
    lastEditedAt: matrix.createdAt,
  };
  const base = {
    from: 'receipts@amctheatres.com',
    readBy: 'pattern' as const,
    viewingId: null,
    movieTitle: null,
    showtimeAt: null,
    theatreName: null,
    confirmation: null,
    ticketCount: null,
    removedViewing: null,
    priorViewing: null,
    watchlistKey: null,
    cancelCandidates: null,
    undoneAt: null,
  };
  const missedCancel = viewings.find(
    (viewing) =>
      viewing.status === 'PLANNED' &&
      viewing.amcConfirmation === null &&
      (viewing.theatre ?? null) !== null &&
      viewing.id !== matrix.id &&
      viewing.showtimeAt > context.now,
  );
  const events: SeedEmailEvent[] = [
    {
      ...base,
      id: 'seed-email-added',
      receivedAt: at(2),
      outcome: 'added',
      subject: 'Your AMC Theatres reservation is confirmed',
      snippet:
        'You’re all set! Galaxy Drift. Confirmation 0195443676. 1 ticket, Standard. AMC Town Center 20. Convenience fee waived for A-List.',
      viewingId: galaxy.id,
      movieTitle: galaxy.movie.title,
      showtimeAt: galaxy.showtimeAt,
      theatreName: 'AMC Town Center 20',
      confirmation: '0195443676',
      ticketCount: 1,
    },
    {
      ...base,
      id: 'seed-email-attached',
      receivedAt: at(5),
      outcome: 'attached',
      readBy: 'ai',
      subject: 'Fwd: Your tickets for The Matrix',
      snippet:
        'Your tickets are ready. The Matrix. Confirmation 0195443701. 2 tickets, Standard. Sales tax included in the total.',
      viewingId: matrix.id,
      movieTitle: matrix.movie.title,
      showtimeAt: matrix.showtimeAt,
      theatreName: 'AMC Town Center 20',
      confirmation: '0195443701',
      ticketCount: 2,
      priorViewing: priorMatrix,
    },
    {
      ...base,
      id: 'seed-email-canceled',
      receivedAt: at(26),
      outcome: 'canceled',
      subject: 'Your AMC Theatres reservation was cancelled',
      snippet:
        'We’ve cancelled your reservation. Dune: Part Two. Confirmation 0195443512. Your A-List ticket for this showing was released.',
      viewingId: removedViewing.id,
      movieTitle: removedViewing.movie.title,
      showtimeAt: removedViewing.showtimeAt,
      theatreName: removedViewing.theatre?.name ?? null,
      confirmation: '0195443512',
      removedViewing,
    },
    {
      ...base,
      id: 'seed-email-cancel-not-found',
      receivedAt: at(40),
      outcome: 'cancelNotFound',
      subject: 'Your A-List Reservation Cancelation',
      snippet:
        'AMC Theatres body, p{margin:0; padding:0;} img{height:auto;}\nWe’ve canceled your reservation as requested.\nConfirmation #: 0195443388\nRefund Date: 11/13/2026',
      ...(missedCancel === undefined
        ? {
            movieTitle: quietCoast.movie.title,
            showtimeAt: getShowtime(context.now, 3, 20, 15),
          }
        : {
            movieTitle: missedCancel.movie.title,
            showtimeAt: missedCancel.showtimeAt,
            theatreName: 'AMC Town Center 20',
            cancelCandidates: [
              {
                viewingId: missedCancel.id,
                title: missedCancel.movie.title,
                showtimeAt: missedCancel.showtimeAt,
                theatreName: missedCancel.theatre?.name ?? null,
                verdict: `Another theater (${missedCancel.theatre?.name ?? ''})`,
                isChosen: false,
              },
            ],
          }),
      confirmation: '0195443388',
    },
    {
      ...base,
      id: 'seed-email-not-ticket',
      receivedAt: at(52),
      outcome: 'notTicket',
      readBy: null,
      from: 'offers@email.amctheatres.com',
      subject: 'Popcorn Tuesday is back',
      snippet: 'Get a free size upgrade on popcorn every Tuesday this month.',
    },
    {
      ...base,
      id: 'seed-email-unread',
      receivedAt: at(70),
      outcome: 'unread',
      readBy: null,
      subject: 'Your AMC Theatres reservation',
      snippet:
        'Reservation details are in your account. Sign in to AMCTheatres.com to see your showing.',
    },
    {
      ...base,
      id: 'seed-email-confirm',
      receivedAt: at(24 * 12),
      outcome: 'confirm',
      readBy: null,
      from: 'google.com',
      subject: 'Gmail Forwarding Confirmation',
      snippet:
        'alex@example.test has requested to automatically forward mail to your email address.',
    },
  ];

  await Promise.all([
    membershipRef
      .collection('emailIntake')
      .doc('address')
      .set({
        address: SEED_EMAIL_ADDRESS,
        confirmUrl: 'https://mail.google.com/mail/vf-seeded-confirmation',
        confirmCode: '123456789',
        confirmAt: at(24 * 12),
        autoConfirm: 'confirmed',
        confirmProvider: 'gmail',
        lastReceivedAt: at(2),
        forwardedAt: at(2),
        createdAt: at(24 * 13),
        updatedAt: at(2),
      }),
    membershipRef
      .collection('emailSetup')
      .doc('progress')
      .set({
        id: 'progress',
        noticeSeenThrough: null,
        createdAt: at(24 * 13),
        updatedAt: at(24 * 11),
      }),
    ...events.map((event) =>
      membershipRef
        .collection('emailEvents')
        .doc(event.id)
        .set({
          ...event,
          expiresAt: Timestamp.fromMillis(
            event.receivedAt + EMAIL_EVENT_KEEP_DAYS * DAY_MS,
          ),
        }),
    ),
    context.firestore.doc('featureGates/a-list').set(
      {
        appId: 'a-list',
        gates: {
          [EMAIL_TICKETS_GATE_ID]: {
            rollout: 'off',
            alwaysOnUids: [FIXTURE_USERS.partnerOne.uid],
            alwaysOffUids: [],
            reason: 'Seeded: Alex tests tickets from email',
            updatedAt: context.now,
          },
          [FRIEND_DAY_STARS_GATE_ID]: {
            rollout: 'off',
            alwaysOnUids: [FIXTURE_USERS.partnerOne.uid],
            alwaysOffUids: [],
            reason: "Seeded: Alex tries friends' days as stars",
            updatedAt: context.now,
          },
        },
      },
      { merge: true },
    ),
  ]);
  return events.length + 3;
}

// Alex has a finished membership; every other fixture account lands on Setup.
export async function seedAList(context: SeedContext): Promise<SeedResult> {
  const alex = FIXTURE_USERS.partnerOne;
  const membershipRef = context.firestore
    .collection('apps')
    .doc('a-list')
    .collection('memberships')
    .doc(alex.uid);
  const setupAt = context.now - 60 * DAY_MS;

  await membershipRef.set({
    uid: alex.uid,
    monthlyCostCents: 2599,
    monthlyTotalCents: 2794,
    taxRate: 0.075,
    startDate: getDayUtc(context.now, 60),
    weeklyGoal: 2,
    monthlyGoal: 6,
    favoriteTheatreId: SEED_THEATRES[0].theatreId,
    ticketPriceKind: 'ADULT',
    showReleasesOnCalendar: true,
    openingAlerts: null,
    setupCompletedAt: setupAt,
    createdAt: setupAt,
    lastEditedAt: setupAt,
  });

  await Promise.all(
    SEED_THEATRES.map((theatre) =>
      membershipRef
        .collection('theatres')
        .doc(theatre.theatreId)
        .set({ ...theatre, createdAt: setupAt, lastEditedAt: setupAt }),
    ),
  );

  const watchlist = getWatchlistFixtures(context.now);
  await Promise.all(
    watchlist.map((item, index) =>
      membershipRef
        .collection('watchlist')
        .doc(item.movieKey)
        .set({
          archivedAt: null,
          archiveReason: null,
          ...item,
          createdAt: setupAt + index * 60_000,
          lastEditedAt: setupAt + index * 60_000,
        }),
    ),
  );

  const viewings = getViewingFixtures(context.now);
  await Promise.all(
    viewings.map((viewing) =>
      membershipRef.collection('viewings').doc(viewing.id).set(viewing),
    ),
  );

  const emailDocuments = await writeSeedEmail(context, membershipRef, viewings);

  const upcoming = viewings.filter((viewing) => viewing.status === 'PLANNED');
  const seedShares = [
    { id: SEED_SHARE_OPEN_ID, pin: null, items: viewings },
    { id: SEED_SHARE_PIN_ID, pin: SEED_SHARE_PIN, items: upcoming },
  ];
  await Promise.all(
    seedShares.map(({ id, pin, items }) =>
      context.firestore
        .collection('apps')
        .doc('a-list')
        .collection('calendarShares')
        .doc(id)
        .set({
          id,
          ownerUid: alex.uid,
          startDate: getDayUtc(context.now, 75),
          endDate: getDayUtcAhead(context.now, 45),
          kind: 'SNAPSHOT',
          pin,
          feedId: null,
          feedPin: null,
          viewings: items.map(toSharedViewing),
          createdAt: context.now - DAY_MS,
          lastEditedAt: context.now - DAY_MS,
        }),
    ),
  );

  await writeSeedFriendCalendars(context, membershipRef, watchlist);

  const previewsViewing = viewings.find(
    (viewing) => viewing.id === PREVIEWS_VIEWING_ID,
  );
  if (previewsViewing) {
    await context.firestore
      .collection('reminders')
      .doc(PREVIEWS_REMINDER_ID)
      .set({
        id: PREVIEWS_REMINDER_ID,
        appId: 'a-list',
        targetUids: [alex.uid],
        title: 'Previews time 📽️',
        body: `Spot a movie you like at ${previewsViewing.movie.title}? Add it to your watchlist while it’s fresh.`,
        scheduledFor:
          previewsViewing.showtimeAt + TRAILER_REMINDER_DELAY_MINUTES * 60_000,
        status: 'pending',
        channels: ['push'],
        relatedEntityPath: `apps/a-list/memberships/${alex.uid}/viewings/${PREVIEWS_VIEWING_ID}`,
        link: '/a-list?tab=watchlist&add=trailers',
        recurrence: 'none',
        createdBy: alex.uid,
        createdAt: context.now,
      });
  }

  return {
    ...EMPTY_SEED_RESULT,
    firestoreDocuments:
      2 +
      SEED_THEATRES.length +
      watchlist.length +
      viewings.length +
      seedShares.length +
      emailDocuments,
  };
}
