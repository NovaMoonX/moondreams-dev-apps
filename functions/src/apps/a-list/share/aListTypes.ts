// Generated from src/apps/a-list/types.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
export interface MembershipProfile {
  /** AMC's theatre number as digits, or `manual-…` for one the member typed; equals the document id; immutable. */
  uid: string;
  /** Before tax: what the member typed in Setup. */
  monthlyCostCents: number;
  /** Tax included: the bill total. Equals `monthlyCostCents` when no bill total was given. */
  monthlyTotalCents: number;
  /** Decimal fraction gauged from the bill (0.075 = 7.5%); null when no bill total was given. */
  taxRate: number | null;
  /** Date-only (UTC midnight): the day the membership started. */
  startDate: number;
  weeklyGoal: number | null;
  monthlyGoal: number | null;
  /** The theater new showings default to; null for none. Documents written before theaters existed lack the key. */
  favoriteTheatreId: string | null;
  /** Which AMC ticket price showtimes show and tickets start from; null means Adult. Documents written before it existed lack the key. */
  ticketPriceKind: TicketPriceKind | null;
  /** Whether watchlist movies show on the calendar on the day they open; null means yes. Documents written before it existed lack the key. */
  showReleasesOnCalendar: boolean | null;
  /** The Thursday notification about watchlist movies about to open; null until the member answers the offer. Documents written before it existed lack the key. */
  openingAlerts: OpeningAlerts | null;
  /** Immutable; its presence is what "Setup is done" means. */
  setupCompletedAt: number;
  createdAt: number;
  lastEditedAt: number;
}

export interface OpeningAlerts {
  isOn: boolean;
  /** IANA zone whose Thursday morning it goes out in; null reads as UTC. */
  timeZone: string | null;
}

/** Written only by the server: what the last weekly notice decided, for debug viewers. */
export interface OpeningNoticeRecord {
  /** The Friday the seven days start on, "YYYY-MM-DD". */
  week: string;
  zone: string | null;
  decidedAt: number;
  outcome: 'nothing' | 'sending' | 'sent' | 'noDevice' | 'held' | 'failed';
  title: string | null;
  body: string | null;
  link: string | null;
  movies: {
    movieKey: string;
    title: string;
    /** Date-only (UTC midnight). */
    releaseDate: number | null;
    /** Date-only: the watchlist's date before that run asked for it again. */
    previousReleaseDate: number | null;
    verdict: 'told' | 'archived' | 'seen' | 'planned' | 'movedOut';
  }[];
  otherCount: number;
  failedLookups: number;
}

export type TicketPriceKind = 'ADULT' | 'SENIOR' | 'CHILD';

/** AMC's list price for each kind of ticket, before tax and fees; null when AMC lists none. */
export type TicketPrices = Record<TicketPriceKind, number | null>;

export type AListTab = 'dashboard' | 'calendar' | 'watchlist';

export type AmcFormat =
  'STANDARD' | 'DOLBY_CINEMA' | 'IMAX' | 'PRIME' | 'REALD_3D' | 'LASER';
export type WatchPriority = 'MUST_SEE' | 'WANT_TO_SEE' | 'IF_I_HAVE_TIME';
export type ViewingStatus = 'PLANNED' | 'SEEN';
export type WatchlistFilter = 'opening' | WatchPriority | 'seen' | 'archived';

export type WatchlistSort = 'default' | 'releaseDate' | 'title' | 'addedAt';
export type TicketEntryMode = 'ITEMIZED' | 'ALL_IN';

export interface MovieSnapshot {
  title: string;
  /** Date-only (UTC midnight): the US theatrical release date; null if unknown. */
  releaseDate: number | null;
  /** https URL from the provider; null for a manually added movie or when the provider has none. */
  posterUrl: string | null;
  runtimeMinutes: number | null;
  /** "PG-13", "R", …; null if unrated or unknown. */
  contentRating: string | null;
}

export interface MovieSearchResult {
  /** Provider-namespaced id, e.g. "tmdb-438631", "imdb-tt0133093". */
  movieKey: string;
  title: string;
  year: number | null;
  posterUrl: string | null;
  /** The film's synopsis, trimmed; null when the provider has none. */
  overview: string | null;
}

export interface PopularMovie extends MovieSearchResult {
  /** Date-only (UTC midnight) when the film opens in the future; null once it is in theaters. */
  opensOn: number | null;
  /** https link to the film's trailer on YouTube; null when the provider has none. */
  trailerUrl: string | null;
  /** Up to three genre names, most prominent first. */
  genres: string[];
}

export type AListOverlay =
  /** `quick` is the trailers loop: one tap saves a result with the default priority, which the person can change on the pick's card, and the search stays open. */
  | { kind: 'add'; destination: 'watchlist'; mode?: 'quick' }
  /** `date` is a local "YYYY-MM-DD" the date field starts on. */
  /** `past` is the backfill loop: "Add + another" keeps the drawer open for the next movie. */
  | {
      kind: 'add';
      destination: 'calendar';
      date: string;
      mode: 'single' | 'past';
    }
  | { kind: 'day'; dayKey: string }
  | { kind: 'viewing'; id: string }
  | {
      kind: 'watchlistItem';
      movieKey: string;
      /** The Friday of the notification it was opened from, "YYYY-MM-DD". */
      linkedWeek?: string | null;
    }
  | { kind: 'tickets'; view: 'paid' | 'unpriced' }
  | { kind: 'theaters' }
  | { kind: 'membership'; section?: 'notifications' }
  | { kind: 'emailTickets'; returnTo?: 'membership' }
  | { kind: 'projection' }
  | { kind: 'share' };

export interface WatchlistItem {
  /** Provider-namespaced id ("imdb-tt0133093"); equals the document id; immutable. */
  movieKey: string;
  movie: MovieSnapshot;
  priority: WatchPriority;
  /** null = no preference. */
  preferredFormat: AmcFormat | null;
  /** Instant: when the member archived it; null while it is on the active list. Documents written before archiving existed lack the key. */
  archivedAt: number | null;
  /** Why it was archived; set exactly when `archivedAt` is. Documents written before archiving existed lack the key. */
  archiveReason: string | null;
  createdAt: number;
  lastEditedAt: number;
}

export interface Viewing {
  id: string;
  /** Immutable; to change the movie, remove the viewing and add another. */
  movieKey: string;
  /** Copied at creation and never refreshed, so a viewing outlives its watchlist item. */
  movie: MovieSnapshot;
  /** Instant: when the showing starts. */
  showtimeAt: number;
  /** Instant: showtime + previews + runtime; recomputed whenever the showtime changes. */
  endsAt: number;
  /** PLANNED → SEEN; never back. */
  status: ViewingStatus;
  /** null until "Mark paid" or "Yes, I paid" in the add form. Documents written before tickets existed lack the key. */
  ticket: Ticket | null;
  /** Copied when the theater is picked, so a showing outlives a removed theater. Documents written before theaters existed lack the key. */
  theatre: TheatreSnapshot | null;
  /** The AMC showing the member picked to buy, until a ticket is recorded. Documents written before it existed lack the key. */
  purchase: PurchasePlan | null;
  /** 0.5–5 stars in half steps, only once seen. Older documents hold whole stars, and those written before ratings existed lack the key. */
  rating: number | null;
  /** The pending push that nudges them to add trailers once the showing starts. Documents written before it existed lack the key. */
  trailerReminderId: string | null;
  /** AMC's ticket confirmation number, from a forwarded reservation email; a cancellation email finds the showing by it. null when typed in; documents written before it lack the key. */
  amcConfirmation: string | null;
  /** The tickets AMC's order still holds, from the reservation email and less each partial refund; null when typed in or written before it existed (a cancellation then takes the whole showing). */
  amcTicketCount: number | null;
  /** The refund emails already counted (an order number, else a key of confirmation, count and date), so a repeated email changes nothing. null when none, and on older documents. */
  amcRefundedOrders: string[] | null;
  /** The forwarded email that added or priced this showing; null otherwise, and missing on older documents. */
  emailEventId: string | null;
  createdAt: number;
  lastEditedAt: number;
}

export type TaxChoice = 'AMC' | 'USUAL';

/** What a non-member would have paid. Always `totalCents = priceCents + feeAvoidedCents + taxCents`. */
export interface Ticket {
  /** How the member entered it; reopening the form restores this mode. */
  entryMode: TicketEntryMode;
  format: AmcFormat;
  /** Before tax. Exact when itemized; estimated from the total when all-in. */
  priceCents: number;
  /** A Standard ticket for the same showing, before tax; null for a Standard ticket or when unknown. */
  standardPriceCents: number | null;
  /** The convenience fee a non-member would have paid; members pay none. */
  feeAvoidedCents: number;
  /** The rate chosen on this ticket; null when none was chosen. */
  taxRate: number | null;
  taxCents: number;
  /** Which figure the tax matched when AMC's tax and the usual rate disagreed; null otherwise. Tickets saved before it lack the key. */
  taxChoice: TaxChoice | null;
  /** Exact as entered when all-in. */
  totalCents: number;
}

export interface TheatreSnapshot {
  /** AMC's theatre number as digits, or `manual-…` for one the member typed. */
  theatreId: string;
  name: string;
  city: string | null;
  state: string | null;
  /** IANA zone the theater keeps time in; null for a typed theater. Documents written before it lack the key. */
  timeZone: string | null;
}

/** A theater the member goes to; the document id is `theatreId`. */
export interface AListTheatre {
  /** Equals the document id; immutable. */
  theatreId: string;
  name: string;
  addressLine: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  latitude: number | null;
  longitude: number | null;
  /** IANA zone the theater keeps time in; null for a typed theater. Documents written before it lack the key. */
  timeZone: string | null;
  createdAt: number;
  lastEditedAt: number;
}

/** A theater before it is saved. */
export type TheatreDraft = Omit<AListTheatre, 'createdAt' | 'lastEditedAt'>;

export type ShareRangeKind =
  'LIVE' | 'THIS_WEEK' | 'NEXT_WEEK' | 'THIS_MONTH' | 'NEXT_MONTH' | 'CUSTOM';

/** A snapshot is frozen when it is made; a live share always shows the calendar as it is now. */
export type ShareKind = 'SNAPSHOT' | 'LIVE';

/** One showing as a visitor sees it: no ids, prices, ratings or anything that says whose calendar it is. */
export interface SharedViewing {
  title: string;
  posterUrl: string | null;
  runtimeMinutes: number | null;
  contentRating: string | null;
  /** Instant: when the showing starts. */
  showtimeAt: number;
  status: ViewingStatus;
  /** Only known once a ticket is on record; null otherwise. */
  format: AmcFormat | null;
  theatreName: string | null;
}

/**
 * Part of the calendar behind an unguessable link: a frozen copy of some dates (a snapshot), or the whole calendar as it is now (live).
 */
export interface CalendarShare {
  /** Equals the document id and the token in the link; immutable. */
  id: string;
  /** Immutable; only the owner can read, change or delete the share. */
  ownerUid: string;
  /** Immutable. Missing on shares made before live ones existed, which are snapshots. */
  kind: ShareKind | null;
  /** Date-only (UTC midnight): the first day included; null for a live share. */
  startDate: number | null;
  /** Date-only (UTC midnight): the last day included; null for a live share. */
  endDate: number | null;
  /** Set only by the server once someone signed in adds the share; changing the PIN or deleting the share retires it. */
  feedId: string | null;
  /** Server-only: the PIN the feed was made under, so a feed from before a PIN change is never handed out. */
  feedPin: string | null;
  /** Four characters a visitor must enter; null when the link is open to anyone who has it. */
  pin: string | null;
  /** The frozen copy for a snapshot; always empty for a live share. */
  viewings: SharedViewing[];
  createdAt: number;
  lastEditedAt: number;
}

/** What the share function returns to a visitor: the calendar without the owner or the PIN. */
export interface SharedCalendar {
  kind: ShareKind;
  startDate: number | null;
  endDate: number | null;
  createdAt: number;
  viewings: SharedViewing[];
}

/** The server-kept copy of a share that people who added it listen to (`apps/a-list/shareFeeds/{feedId}`). */
export interface ShareFeed extends SharedCalendar {
  updatedAt: number;
}

/** A share a member added to their own calendar, under the name of the person it is from. Doc id = the share id. */
export interface AddedCalendar {
  id: string;
  feedId: string;
  /** Who it is from, as the member typed it; unique among the member's people, and shared by every link from one person. */
  personName: string;
  kind: ShareKind;
  /** Whether its showings appear on the member's calendar. */
  isShown: boolean;
  createdAt: number;
  lastEditedAt: number;
}

export type SharedCalendarResult =
  | { status: 'ok'; calendar: SharedCalendar; feedId: string | null }
  | { status: 'pin_required' | 'wrong_pin' | 'not_found' };

/** A theater found through AMC, before it is saved. */
export interface TheatreSearchResult extends TheatreDraft {
  /** From the searched point; null when AMC didn't say. */
  distanceMiles: number | null;
}

/** One showing of a movie at a saved theater, as AMC lists it. */
export interface ShowtimeOption {
  /** AMC's showtime id. */
  showtimeId: string;
  /** Instant: when the showing starts. */
  startsAt: number;
  format: AmcFormat;
  /** The price of the member's chosen ticket kind (Adult unless they changed it) before tax and fees; null when AMC lists none. */
  priceCents: number | null;
  /** The cheapest Standard showing of the same movie that day, for a premium showing; null otherwise. */
  standardPriceCents: number | null;
  /** Every kind of ticket AMC lists for this showing. */
  prices: TicketPrices;
  /** The nearest Standard showing's price of every kind, for a premium showing. */
  standardPrices: TicketPrices;
  /** The sales tax AMC lists on one ticket of each kind. */
  taxes: TicketPrices;
  /** The tax on one ticket of the member's chosen kind; null when AMC lists none. */
  taxCents: number | null;
  /** https link to buy this showing on amctheatres.com. */
  purchaseUrl: string;
  isSoldOut: boolean;
  /** AMC marks the showing as a discount day, so checkout may charge less than these list prices. */
  isDiscountDay: boolean;
}

/** What the member picked on AMC's showtime list; the ticket itself is only recorded once they come back with the fee and tax. */
export interface PurchasePlan {
  showtimeId: string;
  format: AmcFormat;
  priceCents: number | null;
  standardPriceCents: number | null;
  /** AMC's sales tax on one ticket at that price; null when AMC listed none. Plans saved before it existed lack the key. */
  taxCents: number | null;
  purchaseUrl: string;
  /** AMC marks the showing as a discount day; null on plans saved before it existed, which lack the key. */
  isDiscountDay: boolean | null;
  /** Instant: when the member last left for AMC to buy; null until they do. */
  startedAt: number | null;
}

/** A zip code, city or state AMC matched to typed text, for the member to confirm before theaters are looked up. */
export interface TheatrePlace {
  label: string;
  kind: 'zipcode' | 'city' | 'state';
  latitude: number | null;
  longitude: number | null;
  /** AMC's name for the state, like "washington", for kind "state". */
  state: string | null;
}

/** What became of one email that reached the member's forwarding address. */
export type AListEmailOutcome =
  /** A reservation that became a new showing. */
  | 'added'
  /** A reservation whose ticket went onto a showing already planned. */
  | 'attached'
  /** A cancellation that took its showing off the calendar. */
  | 'canceled'
  /** A refund of some of a reservation's tickets; the showing stays. */
  | 'partlyCanceled'
  /** A cancellation whose showing wasn't on the calendar. */
  | 'cancelNotFound'
  /** A reservation or cancellation for a showing already handled. */
  | 'alreadyHandled'
  /** A provider's forwarding confirmation. */
  | 'confirm'
  /** An email that isn't an AMC reservation or cancellation. */
  | 'notTicket'
  /** An AMC email that couldn't be read. */
  | 'unread';

/** One showing a cancellation weighed, written by the server. */
export interface AListCancelCandidate {
  viewingId: string;
  title: string;
  showtimeAt: number;
  theatreName: string | null;
  /** Why it was taken, or the first test it failed ("Another theater (AMC Park Place 16)"). */
  verdict: string;
  isChosen: boolean;
}

/** One email that reached the address, written only by Functions at `emailEvents/{id}` and removed on its own after `EMAIL_EVENT_KEEP_DAYS` (Firestore TTL on `expiresAt`). */
export interface AListEmailEvent {
  id: string;
  /** Instant the email arrived. */
  receivedAt: number;
  outcome: AListEmailOutcome;
  /** The sender's address, lowercase, when it is AMC's (amctheatres.com or a subdomain); otherwise only its domain, so a forwarder's own address is never kept. */
  from: string;
  subject: string;
  /** The start of the email's text with email addresses and member details removed, its line breaks kept, at most 1,200 characters (200 for an email that wasn't a ticket; 300 on one quite old); empty for a forwarding confirmation. */
  snippet: string;
  /** How it was read: AMC's known layout, or Gemini when the layout didn't match; null when nothing was read. */
  readBy: 'pattern' | 'ai' | null;
  /** The showing it added, priced or removed; null for any other outcome. */
  viewingId: string | null;
  movieTitle: string | null;
  /** Instant the showing starts; null when unknown. */
  showtimeAt: number | null;
  theatreName: string | null;
  confirmation: string | null;
  /** How many tickets the reservation was for; the showing records one. null when not a reservation. */
  ticketCount: number | null;
  /** The showing as it was before a cancellation removed it, so Undo can put it back; null otherwise. */
  removedViewing: Viewing | null;
  /** The planned showing as it was before this email put its ticket on it, so Undo can restore it; null otherwise. */
  priorViewing: Viewing | null;
  /** The watchlist entry this email created for the movie, so Undo of an added showing can remove it; null otherwise. */
  watchlistKey: string | null;
  /** A cancellation's nearby showings, nearest first, with why each was or wasn't the one; null on other emails and on events written before it was kept. */
  cancelCandidates: AListCancelCandidate[] | null;
  /** When the member undid what this email did; null otherwise. */
  undoneAt: number | null;
  /** A Firestore Timestamp in the document (the TTL field); read as epoch ms. */
  expiresAt: number;
}

/** What the member has been told about email changes, written by the app at `emailSetup/progress`; one per member. */
export interface AListEmailProgress {
  id: 'progress';
  /** The newest email change shown to the member (an email's `receivedAt`, a server time); null until one has been seen. */
  noticeSeenThrough: number | null;
  createdAt: number;
  updatedAt: number;
}
