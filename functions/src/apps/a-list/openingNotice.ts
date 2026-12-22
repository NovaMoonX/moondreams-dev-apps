// Pure parts of A-List's Thursday notice, kept free of imports so scripts/checks/aListOpeningNotice.ts can run them.

export const DAY_MS = 86_400_000;
/** The notice goes out in this local hour on Thursday, the day before most movies open. */
export const NOTICE_HOUR = 10;
const THURSDAY = 4;
const NOTICE_DAYS = 7;
const MAX_NAME_LENGTH = 40;
const NAMES_SHOWN = 2;
/** Most movies one person's run asks the movie service about. */
export const MAX_LOOKUPS = 40;
/** Most movies a link carries: a push holds about 4 KB in all. */
export const MAX_LINKED_MOVIES = 30;
const PRIORITY_ORDER = ['MUST_SEE', 'WANT_TO_SEE', 'IF_I_HAVE_TIME'];

export interface NoticeWeek {
  /** The Friday it starts on, "YYYY-MM-DD"; one notice per person per week. */
  week: string;
  /** Date-only bounds (UTC midnight): that Friday, and the Friday after, which is left out. */
  from: number;
  until: number;
}

export interface NoticeMovie {
  movieKey: string;
  title: string;
  /** Date-only (UTC midnight); null if unknown. */
  releaseDate: number | null;
  priority: string;
  isArchived: boolean;
}

export type NoticeVerdict =
  'told' | 'archived' | 'seen' | 'planned' | 'movedOut';

export interface JudgedMovie {
  movieKey: string;
  title: string;
  releaseDate: number | null;
  /** The date on the watchlist before this run asked again; the same as `releaseDate` when nothing changed. */
  previousReleaseDate: number | null;
  verdict: NoticeVerdict;
}

export interface MovieHistory {
  seen: ReadonlySet<string>;
  planned: ReadonlySet<string>;
}

/** The seven days from tomorrow when it is Thursday in the notice's hour on the person's own clock; null at any other time. */
export const getNoticeWeek = (clock: {
  date: string;
  hour: number;
}): NoticeWeek | null => {
  const today = Date.parse(`${clock.date}T00:00:00Z`);
  if (new Date(today).getUTCDay() !== THURSDAY || clock.hour !== NOTICE_HOUR) {
    return null;
  }
  const from = today + DAY_MS;
  return {
    week: new Date(from).toISOString().slice(0, 10),
    from,
    until: from + NOTICE_DAYS * DAY_MS,
  };
};

export const isInWeek = (
  releaseDate: number | null,
  { from, until }: Pick<NoticeWeek, 'from' | 'until'>,
) => releaseDate !== null && releaseDate >= from && releaseDate < until;

/** The movies whose dates are worth asking about again, most likely to matter first: this week's, then the nearest dates ahead, then undated ones. Archived and already open ones can't be told about. */
export const pickLookups = (
  movies: NoticeMovie[],
  week: NoticeWeek,
): NoticeMovie[] => {
  const rank = (movie: NoticeMovie) => movie.releaseDate ?? Infinity;
  return movies
    .filter(
      (movie) =>
        !movie.isArchived &&
        (movie.releaseDate === null || movie.releaseDate >= week.from),
    )
    .sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b)))
    .slice(0, MAX_LOOKUPS);
};

const getPriorityRank = (movie: NoticeMovie) => {
  const index = PRIORITY_ORDER.indexOf(movie.priority);
  return index === -1 ? PRIORITY_ORDER.length : index;
};

/** Every movie that opens in the week, or did until its date was asked for again, with why it is or isn't told about; the ones told about come first, in the order the notice names them. */
export const judgeMovies = (
  movies: NoticeMovie[],
  previousDates: ReadonlyMap<string, number | null>,
  history: MovieHistory,
  week: NoticeWeek,
): JudgedMovie[] => {
  const getVerdict = (movie: NoticeMovie): NoticeVerdict => {
    if (movie.isArchived) return 'archived';
    if (!isInWeek(movie.releaseDate, week)) return 'movedOut';
    if (history.seen.has(movie.movieKey)) return 'seen';
    return history.planned.has(movie.movieKey) ? 'planned' : 'told';
  };
  return movies
    .filter(
      (movie) =>
        isInWeek(movie.releaseDate, week) ||
        isInWeek(previousDates.get(movie.movieKey) ?? null, week),
    )
    .sort(
      (a, b) =>
        getPriorityRank(a) - getPriorityRank(b) ||
        (a.releaseDate ?? Infinity) - (b.releaseDate ?? Infinity) ||
        a.title.localeCompare(b.title),
    )
    .map((movie) => ({
      movieKey: movie.movieKey,
      title: movie.title,
      releaseDate: movie.releaseDate,
      previousReleaseDate: previousDates.get(movie.movieKey) ?? null,
      verdict: getVerdict(movie),
    }))
    .sort((a, b) => Number(b.verdict === 'told') - Number(a.verdict === 'told'));
};

const cleanTitle = (title: string) => {
  const text = title.replace(/\s+/g, ' ').trim();
  return text.length > MAX_NAME_LENGTH
    ? `${text.slice(0, MAX_NAME_LENGTH - 1).trimEnd()}…`
    : text;
};

const formatTitles = (titles: string[], joiner: string) => {
  const names = titles.slice(0, NAMES_SHOWN).map(cleanTitle);
  const rest = titles.length - NAMES_SHOWN;
  return rest > 0
    ? `${names.join(', ')} and ${rest} more`
    : names.join(joiner);
};

/** "Opening Friday" when every movie opens on one day, else "Opening soon" with no day; at most two titles. Null with nothing to tell. */
export const getNoticeMessage = (told: JudgedMovie[]) => {
  if (told.length === 0) return null;
  const titles = told.map((movie) => movie.title);
  const firstDay = told[0].releaseDate;
  if (firstDay === null || told.some((movie) => movie.releaseDate !== firstDay)) {
    return { title: 'Opening soon', body: formatTitles(titles, ', ') };
  }
  const day = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    timeZone: 'UTC',
  }).format(firstDay);
  return { title: `Opening ${day}`, body: formatTitles(titles, ' and ') };
};

/** Carries the very movies the notice is about, so a late tap still lands on them; the week lets the page say which have moved. */
export const getNoticeLink = (told: JudgedMovie[], week: NoticeWeek) => {
  const keys = told
    .slice(0, MAX_LINKED_MOVIES)
    .map((movie) => encodeURIComponent(movie.movieKey))
    .join(',');
  return `/a-list?tab=watchlist&movies=${keys}&week=${week.week}`;
};
