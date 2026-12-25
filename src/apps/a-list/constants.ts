import type { PillOption } from '@/components/PillGroup';
import type { SortOrder } from '@/components/SortControl';
import type {
  AListTab,
  AmcFormat,
  ShareRangeKind,
  TicketPriceKind,
  WatchlistFilter,
  WatchlistSort,
  WatchPriority,
} from '@apps/a-list/types';

/** The feature switch for archiving (`FEATURE_GATES`). */
export const ARCHIVE_GATE_ID = 'archive';

/** The feature switch for release days on the calendar (`FEATURE_GATES`). */
export const CALENDAR_RELEASES_GATE_ID = 'calendar-releases';
export const EMAIL_TICKETS_GATE_ID = 'amc-emails';
/** The feature switch that stars a calendar day's number when friends have plans (`FEATURE_GATES`). */
export const FRIEND_DAY_STARS_GATE_ID = 'friend-day-stars';
export const EMAIL_EVENT_KEEP_DAYS = 30;

export const EMAIL_TICKETS_TITLE = 'Tickets from your AMC emails';

/** The header title where the long one is cut off on a narrow phone. */
export const EMAIL_TICKETS_SHORT_TITLE = 'AMC emails';

/** The forwarding address's local part before its token; matches the server's. */
export const EMAIL_ADDRESS_PREFIX = 'amc';

export const EMAIL_SETUP_LINE =
  'Forward your AMC reservation and cancellation emails here, by hand or with your email’s own rules, and your calendar keeps up. Anything else is skipped.';

/** What AMC's ticket emails share, offered as a starting point for the member's own mail filter. */
export const EMAIL_FILTER = {
  sender: 'noreply@email.amctheatres.com',
  phrase: 'order number',
};

export const A_LIST_TABS: AListTab[] = ['dashboard', 'calendar', 'watchlist'];
export const DEFAULT_A_LIST_TAB: AListTab = 'calendar';

export const A_LIST_TAB_LABELS: Record<AListTab, string> = {
  dashboard: 'Dashboard',
  calendar: 'Calendar',
  watchlist: 'Watchlist',
};

export const A_LIST_PERKS = [
  { emoji: '🎟️', text: 'See up to four movies every week' },
  {
    emoji: '📽️',
    text: 'Premium formats are included, like IMAX, Dolby Cinema, PRIME and RealD 3D',
  },
  { emoji: '💸', text: 'No convenience fees when you book online' },
  { emoji: '🥤', text: 'Free size upgrades on popcorn and fountain drinks' },
  { emoji: '⭐', text: 'All the other AMC Stubs Premiere perks' },
];

export const MAX_TAX_RATE = 0.25;
/** Matches the rules' cap on any stored amount. */
export const MAX_AMOUNT_CENTS = 1_000_000;
export const MAX_WEEKLY_GOAL = 21;
export const MAX_MONTHLY_GOAL = 93;

export const MOVIE_SEARCH_MIN_CHARS = 2;
export const MOVIE_DETAILS_STALE_MS = 24 * 60 * 60 * 1000;
export const REFRESH_BATCH_SIZE = 10;

export const AMC_FORMATS: AmcFormat[] = [
  'STANDARD',
  'DOLBY_CINEMA',
  'IMAX',
  'PRIME',
  'REALD_3D',
  'LASER',
];

/** Showtimes list the premium formats first, Standard last. */
export const AMC_FORMAT_DISPLAY_ORDER: AmcFormat[] = [
  'DOLBY_CINEMA',
  'IMAX',
  'PRIME',
  'REALD_3D',
  'LASER',
  'STANDARD',
];

export const AMC_FORMAT_LABELS: Record<AmcFormat, string> = {
  STANDARD: 'Standard',
  DOLBY_CINEMA: 'Dolby Cinema',
  IMAX: 'IMAX',
  PRIME: 'PRIME at AMC',
  REALD_3D: 'RealD 3D',
  LASER: 'Laser',
};

export const TICKET_PRICE_KINDS: TicketPriceKind[] = [
  'ADULT',
  'SENIOR',
  'CHILD',
];

export const TICKET_PRICE_KIND_LABELS: Record<TicketPriceKind, string> = {
  ADULT: 'Adult',
  SENIOR: 'Senior',
  CHILD: 'Child',
};

export const DEFAULT_TICKET_PRICE_KIND: TicketPriceKind = 'ADULT';

export const ARCHIVE_REASONS = [
  'No longer in theaters',
  'Not interested anymore',
  'Watching it at home instead',
  'Waiting for streaming',
];

export const MAX_ARCHIVE_REASON_LENGTH = 80;

export const WATCH_PRIORITIES: WatchPriority[] = [
  'MUST_SEE',
  'WANT_TO_SEE',
  'IF_I_HAVE_TIME',
];

export const WATCH_PRIORITY_LABELS: Record<WatchPriority, string> = {
  MUST_SEE: 'Must See',
  WANT_TO_SEE: 'Want to See',
  IF_I_HAVE_TIME: 'If I Have Time',
};

export const WATCH_PRIORITY_EMOJIS: Record<WatchPriority, string> = {
  MUST_SEE: '🔥',
  WANT_TO_SEE: '🍿',
  IF_I_HAVE_TIME: '⏳',
};

export const DEFAULT_WATCH_PRIORITY: WatchPriority = 'WANT_TO_SEE';

/** Used when the provider has no runtime. */
export const DEFAULT_RUNTIME_MINUTES = 120;
/** Trailers before the feature: a showing ends at showtime + previews + runtime. */
export const PREVIEWS_BUFFER_MINUTES = 20;
export const DEFAULT_SHOWTIME = '19:00';
/** The "add from trailers" strip shows from this long before a planned showing until this long after it starts. */
export const PREVIEWS_WINDOW_BEFORE_MINUTES = 10;
/** Trailers run about 20 minutes past the listed start, plus a 10-minute buffer. */
export const PREVIEWS_WINDOW_AFTER_MINUTES = 30;
/** Push sent this long after a planned showing starts, once the trailers are rolling. */
export const TRAILER_REMINDER_DELAY_MINUTES = 5;
/** Phones are often off in the theater, so the push waits until after the movie, while the trailers are still fresh. */
export const TRAILER_REMINDER_USEFUL_FOR_MINUTES = 180;
/** AMC's week turns over on Friday (5), when new releases open; the calendar grid itself still starts on Sunday. */
export const WEEK_STARTS_ON = 5;

export const MAX_THEATRES = 10;
export const THEATRE_NAME_MAX_CHARS = 60;
export const THEATRE_SEARCH_MIN_CHARS = 3;
export const THEATRE_SEARCH_MAX_CHARS = 60;
/** A searched place with no theater closer than this gets a note that AMC isn't there. */
export const THEATRE_FAR_AWAY_MILES = 25;
/** The most theaters the finder lists for a whole state. */
export const THEATRE_STATE_RESULT_CAP = 25;
export const THEATRE_STALE_MS = 60 * 60 * 1000;
export const SHOWTIMES_STALE_MS = 5 * 60 * 1000;

export const MAX_FEE_CHIPS = 4;
export const MAX_TAX_CHIPS = 4;

/** The Opening tab lists unseen movies releasing from today through this many days out. */
export const OPENING_WINDOW_DAYS = 7;

export const WATCHLIST_SORT_OPTIONS: PillOption<WatchlistSort>[] = [
  { value: 'default', label: 'Default', emoji: '🎟️' },
  { value: 'releaseDate', label: 'Release date', emoji: '📅' },
  { value: 'title', label: 'Title', emoji: '🔤' },
  { value: 'addedAt', label: 'Date added', emoji: '🕒' },
];

/** The first option is each sort's natural direction, the second its flip. */
export const WATCHLIST_SORT_ORDERS: Partial<
  Record<WatchlistSort, [PillOption<SortOrder>, PillOption<SortOrder>]>
> = {
  releaseDate: [
    { value: 'natural', label: 'Newest first' },
    { value: 'reversed', label: 'Oldest first' },
  ],
  title: [
    { value: 'natural', label: 'A to Z' },
    { value: 'reversed', label: 'Z to A' },
  ],
  addedAt: [
    { value: 'natural', label: 'Newest first' },
    { value: 'reversed', label: 'Oldest first' },
  ],
};

/** Pills that narrow the watchlist; none on means everything unseen. Priorities combine with "or", the rest with "and"; Seen swaps the list to movies already watched. */
export const WATCHLIST_FILTERS: WatchlistFilter[] = [
  'opening',
  'MUST_SEE',
  'WANT_TO_SEE',
  'IF_I_HAVE_TIME',
  'seen',
  'archived',
];

export const MAX_CALENDAR_SHARES = 10;
export const MAX_SHARE_RANGE_DAYS = 366;
/** Matches the rules' cap on the viewings one share can hold. */
export const MAX_SHARED_VIEWINGS = 400;
export const SHARE_PIN_LENGTH = 4;
export const SHARE_ID_LENGTH = 26;
/** Longest name a member can give the person a shared calendar is from. */
export const MAX_PERSON_NAME_LENGTH = 40;

export const SHARE_RANGE_OPTIONS: {
  value: ShareRangeKind;
  label: string;
  emoji: string;
}[] = [
  { value: 'LIVE', label: 'Everything, kept up to date', emoji: '📡' },
  { value: 'THIS_MONTH', label: 'This month', emoji: '🗓️' },
  { value: 'NEXT_MONTH', label: 'Next month', emoji: '➡️' },
  { value: 'THIS_WEEK', label: 'This week', emoji: '⭐' },
  { value: 'NEXT_WEEK', label: 'Next week', emoji: '⏭️' },
  { value: 'CUSTOM', label: 'Pick dates', emoji: '✏️' },
];

/** A-List bills at least this many months before it can be cancelled. */
export const MIN_CONTRACT_MONTHS = 3;
/** A-List covers up to this many movies in a week (Friday to Thursday). */
export const MAX_MOVIES_PER_WEEK = 4;
export const MAX_MOVIES_PER_MONTH = 18;

/** What a notification's link puts on the address: the movies it was about, the Friday its seven days start on, and a screen to add from. The server writes the first two. */
export const LINK_MOVIES_PARAM = 'movies';
export const LINK_WEEK_PARAM = 'week';
export const LINK_ADD_PARAM = 'add';
export const LINK_ADD_TRAILERS = 'trailers';
