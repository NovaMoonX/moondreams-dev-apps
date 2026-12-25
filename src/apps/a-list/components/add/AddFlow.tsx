import { useEffect, useRef, useState, type RefObject } from 'react';

import { Button, Form } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useStore } from 'react-redux';
import { ChevronLeft, ExternalLink, Play } from 'lucide-react';

import DebugDetails from '@/components/DebugDetails';
import ModalFooterActions from '@/components/ModalFooterActions';
import ShowMoreButton from '@/components/ShowMoreButton';
import Pill from '@/components/Pill';
import { SubviewHeader } from '@/components/Subview';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useAuth } from '@/hooks/useAuth';
import { useBackStep } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useNow } from '@/hooks/useNow';
import { useAppDispatch, useAppSelector, type RootState } from '@/store';
import {
  fromDateInputValue,
  fromLocalDateAndTimeInputValues,
  toDateInputValue,
  toLocalDateInputValue,
  toLocalTimeInputValue,
} from '@/utils/dateInputUtils';
import { reportFallback } from '@/lib/fallbacks/fallbacks';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { generateUuid } from '@/utils';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  createDateInputField,
  createTimeInputField,
} from '@/utils/formFactoryHelpers';
import { formatDateUTC, formatDuration } from '@/utils/formatUtils';
import ManualMovieForm, {
  type ManualMovieDraft,
} from '@apps/a-list/components/add/ManualMovieForm';
import MoviePicker from '@apps/a-list/components/add/MoviePicker';
import PastMoviesStrip from '@apps/a-list/components/add/PastMoviesStrip';
import TrailerPickSheet, {
  type TrailerPickMovie,
} from '@apps/a-list/components/add/TrailerPickSheet';
import TrailerPicksList, {
  type TrailerPick,
} from '@apps/a-list/components/add/TrailerPicksList';
import PosterCover from '@apps/a-list/components/shared/PosterCover';
import ShowtimePicker from '@apps/a-list/components/viewing/ShowtimePicker';
import TheaterPills from '@apps/a-list/components/viewing/TheaterPills';
import TicketFields from '@apps/a-list/components/viewing/TicketFields';
import { useTicketSuggestion } from '@apps/a-list/hooks/useTicketSuggestion';
import WatchlistDetailsFields, {
  type WatchlistDetailsValues,
} from '@apps/a-list/components/watchlist/WatchlistDetailsFields';
import {
  DEFAULT_SHOWTIME,
  DEFAULT_WATCH_PRIORITY,
  PREVIEWS_WINDOW_BEFORE_MINUTES,
  WATCH_PRIORITY_LABELS,
} from '@apps/a-list/constants';
import {
  movieDetailsQueryOptions,
  movieTrailerQueryOptions,
} from '@apps/a-list/queries/movieQueries';
import { addViewing } from '@apps/a-list/store/actions/viewingActions';
import {
  addWatchlistItem,
  refreshWatchlistMovie,
  removeWatchlistItem,
  updateWatchlistItem,
} from '@apps/a-list/store/actions/watchlistActions';
import {
  evaluateTicketDraft,
  getInitialTicketDraft,
  type TicketDraft,
} from '@apps/a-list/utils/ticketDraft';
import { getReleaseLabel } from '@apps/a-list/utils/releaseLabel';
import { computeEndsAt } from '@apps/a-list/utils/viewingState';
import {
  selectMembership,
  selectTheatres,
  selectPreviewsWindowViewing,
  selectSeenCountByMovieKey,
  selectActiveWatchlistItems,
} from '@apps/a-list/store/selectors';
import type {
  AListOverlay,
  MovieSearchResult,
  PopularMovie,
  MovieSnapshot,
  ShowtimeOption,
  TheatreSnapshot,
  WatchPriority,
} from '@apps/a-list/types';
import {
  applyPurchaseToDraft,
  toPurchasePlan,
} from '@apps/a-list/utils/purchase';
import { toTheatreSnapshot } from '@apps/a-list/utils/theatres';

const SYNOPSIS_FOLD_CHARS = 200;
const PICK_DETAILS_FALLBACK_KEY = 'a-list-trailer-pick-details';
const undonePickToasts = new Set<string>();

interface ShowtimeValues {
  date: string;
  time: string;
}

export type AddSelection =
  | { kind: 'search'; result: MovieSearchResult | PopularMovie }
  | {
      kind: 'known';
      movieKey: string;
      movie: MovieSnapshot;
      isManual: boolean;
    };

const INITIAL_WATCHLIST_DETAILS: WatchlistDetailsValues = {
  priority: DEFAULT_WATCH_PRIORITY,
  preferredFormat: 'NONE',
};
const EMPTY_MANUAL_DRAFT: ManualMovieDraft = {
  title: '',
  releaseDate: '',
  showReleaseDate: false,
};
const SHOWTIME_FIELDS = [
  createDateInputField({
    name: 'date',
    label: 'Date',
    variant: 'outline',
    rounded: 'full',
  }),
  createTimeInputField({
    name: 'time',
    label: 'Showtime',
    variant: 'outline',
    rounded: 'full',
  }),
];

function getRewatchNote(seenCount: number) {
  if (seenCount === 0) return null;
  if (seenCount === 1) return '↺ Seen once before. This will be a rewatch.';
  return `↺ Seen ${seenCount} times before. This will be a rewatch.`;
}

interface AddFlowProps {
  overlay: Extract<AListOverlay, { kind: 'add' }>;
  onClose: () => void;
  initialSelection?: AddSelection;
  onBack?: () => void;
  /** Set when the flow is a screen of its own: it then draws its own header, whose back control steps back before it exits. */
  title?: string;
  stepBackRef?: RefObject<(() => void) | null>;
  /** Filled with the flow's own way out, which asks before dropping what was picked or typed, for the sheet's close and back gesture. */
  closeRef?: RefObject<(() => void) | null>;
}

export function AddFlow({
  overlay,
  onClose,
  initialSelection,
  onBack,
  title,
  stepBackRef,
  closeRef,
}: AddFlowProps) {
  const { user } = useAuth();
  const dispatch = useAppDispatch();
  const { addToast, removeToast } = useToast();
  const queryClient = useQueryClient();
  const store = useStore<RootState>();
  const now = useNow();
  const isPhone = useMediaQuery().isBelow('sm');
  const seenCounts = useAppSelector(selectSeenCountByMovieKey);
  const membership = useAppSelector(selectMembership);
  const theatres = useAppSelector(selectTheatres);
  const watchlist = useAppSelector(selectActiveWatchlistItems);
  const previewsViewing = useAppSelector((state) =>
    selectPreviewsWindowViewing(state, now),
  );
  // What counts as "added from trailers": everything saved since the previews window opened, as of this screen opening.
  const [trailersSince] = useState(() =>
    previewsViewing
      ? previewsViewing.showtimeAt - PREVIEWS_WINDOW_BEFORE_MINUTES * 60_000
      : now,
  );
  const [ticketDraft, setTicketDraft] = useState<TicketDraft | null>(null);
  const [pickedShowtime, setPickedShowtime] = useState<{
    theatreId: string;
    option: ShowtimeOption;
  } | null>(null);
  // The date form only reads its values once, so each pick remounts it with a new key, even for the same showtime.
  const [pickCount, setPickCount] = useState(0);
  // Untouched, the favorite theater is picked for them; once they tap a pill (or clear it) their choice stands.
  const [theatreChoice, setTheatreChoice] = useState<
    TheatreSnapshot | null | undefined
  >(undefined);
  const [query, setQuery] = useState('');
  const [isAddingByTitle, setIsAddingByTitle] = useState(false);
  // A film picked from the suggestions is only browsed until the person says they want it.
  const [wantsPickedFilm, setWantsPickedFilm] = useState(false);
  const [isSynopsisOpen, setIsSynopsisOpen] = useState(false);
  const [manualDraft, setManualDraft] =
    useState<ManualMovieDraft>(EMPTY_MANUAL_DRAFT);
  const [selection, setSelection] = useState<AddSelection | null>(
    initialSelection ?? null,
  );
  const [watchlistValues, setWatchlistValues] =
    useState<WatchlistDetailsValues>(INITIAL_WATCHLIST_DETAILS);
  const [showtimeValues, setShowtimeValues] = useState<ShowtimeValues>({
    date: overlay.destination === 'calendar' ? overlay.date : '',
    time: DEFAULT_SHOWTIME,
  });
  const [openedShowtimeValues] = useState(showtimeValues);
  const [isSaving, setIsSaving] = useState(false);
  // Trailer picks show the moment they are tapped and save in the background, so the search stays free for the next one.
  const [pendingPicks, setPendingPicks] = useState<TrailerPick[]>([]);
  const [removingPickKey, setRemovingPickKey] = useState<string | null>(null);
  // A tap opens the movie's details first, so a title that sounds like another is never saved by mistake.
  const [openPick, setOpenPick] = useState<TrailerPickMovie | null>(null);
  const [pickSources, setPickSources] = useState<
    Record<string, TrailerPickMovie>
  >({});
  const [chosenPriorities, setChosenPriorities] = useState<
    Record<string, WatchPriority>
  >({});
  // The save reads the latest choice, which can change while it waits on the network.
  const chosenPrioritiesRef = useRef<Record<string, WatchPriority>>({});
  const savingPickKeysRef = useRef(new Set<string>());
  const [addedSoFar, setAddedSoFar] = useState<{
    count: number;
    lastTitle: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const searchedKey =
    selection?.kind === 'search' ? selection.result.movieKey : null;
  const details = useQuery({
    ...movieDetailsQueryOptions(searchedKey ?? ''),
    enabled: searchedKey !== null,
  });
  const movie = selection?.kind === 'known' ? selection.movie : details.data;
  const movieKey =
    selection?.kind === 'known' ? selection.movieKey : searchedKey;
  const fallbackTitle =
    selection?.kind === 'search' ? selection.result.title : '';
  const fallbackPoster =
    selection?.kind === 'search' ? selection.result.posterUrl : null;
  const popularPick =
    selection?.kind === 'search' && 'genres' in selection.result
      ? selection.result
      : null;
  const todayDay = fromDateInputValue(toLocalDateInputValue(now)) ?? 0;
  const showtimeAt = fromLocalDateAndTimeInputValues(
    showtimeValues.date,
    showtimeValues.time,
  );
  const isCalendar = overlay.destination === 'calendar';
  const isPast = overlay.destination === 'calendar' && overlay.mode === 'past';
  // Someone adding a movie they've already seen doesn't need to be told what it is.
  const overview =
    selection?.kind === 'search' && !isPast ? selection.result.overview : null;
  const canLookUpTrailer =
    searchedKey !== null && popularPick === null && !isPast;
  const trailer = useQuery({
    ...movieTrailerQueryOptions(searchedKey ?? ''),
    enabled: canLookUpTrailer,
  });
  // A query that is off still hands back what it kept from an earlier look.
  const lookedUpTrailerUrl = canLookUpTrailer ? trailer.data : null;
  const hasTrailerFailed = canLookUpTrailer && trailer.isError;
  const trailerUrl = popularPick?.trailerUrl ?? lookedUpTrailerUrl ?? null;
  const isQuick =
    overlay.destination === 'watchlist' && overlay.mode === 'quick';
  const savedPicks = isQuick
    ? watchlist
        .filter((item) => item.createdAt >= trailersSince)
        .sort((left, right) => right.createdAt - left.createdAt)
    : [];
  const savedPickKeys = new Set(savedPicks.map((item) => item.movieKey));
  const trailerPicks: TrailerPick[] = [
    ...pendingPicks.filter((pick) => !savedPickKeys.has(pick.movieKey)),
    ...savedPicks.map((item) => ({
      movieKey: item.movieKey,
      title: item.movie.title,
      posterUrl: item.movie.posterUrl,
      priority: item.priority,
      isSaving: false,
    })),
  ].map((pick) => ({
    ...pick,
    priority: chosenPriorities[pick.movieKey] ?? pick.priority,
  }));
  const toPickMovie = (pick: TrailerPick): TrailerPickMovie => {
    const known = pickSources[pick.movieKey];
    if (known) {
      return known;
    }

    const releaseDate =
      watchlist.find((item) => item.movieKey === pick.movieKey)?.movie
        .releaseDate ?? null;
    return {
      movieKey: pick.movieKey,
      title: pick.title,
      posterUrl: pick.posterUrl,
      year:
        releaseDate === null ? null : new Date(releaseDate).getUTCFullYear(),
      releaseDate,
      overview: null,
      genres: [],
    };
  };
  const openPickEntry =
    openPick === null
      ? undefined
      : trailerPicks.find((pick) => pick.movieKey === openPick.movieKey);
  // Past mode only adds seen movies, so the showing must have ended, not just started.
  const isNotYetShown =
    isPast &&
    showtimeAt !== undefined &&
    movie !== undefined &&
    computeEndsAt(showtimeAt, movie.runtimeMinutes) > now;
  const startDateKey = membership ? toDateInputValue(membership.startDate) : '';
  const isBeforeStart =
    isCalendar &&
    showtimeValues.date !== '' &&
    showtimeValues.date < startDateKey;
  const favoriteTheatre =
    theatres.find(
      (theatre) => theatre.theatreId === membership?.favoriteTheatreId,
    ) ?? (theatres.length === 1 ? theatres[0] : undefined);
  const theatre =
    theatreChoice === undefined
      ? favoriteTheatre
        ? toTheatreSnapshot(favoriteTheatre)
        : null
      : theatreChoice;
  // A pick only counts while the theater and the time still match it, so editing either one drops it.
  const activePick =
    pickedShowtime &&
    pickedShowtime.theatreId === theatre?.theatreId &&
    pickedShowtime.option.startsAt === showtimeAt
      ? pickedShowtime.option
      : null;
  const ticketSuggestion = useTicketSuggestion(
    theatre?.theatreId ?? null,
    ticketDraft?.format ?? 'STANDARD',
  );
  const ticketResult = ticketDraft
    ? evaluateTicketDraft(ticketDraft, ticketSuggestion)
    : null;
  const canSave =
    !isBeforeStart &&
    !isNotYetShown &&
    (ticketResult === null || ticketResult.isValid) &&
    movie !== undefined &&
    movieKey !== null &&
    (!isCalendar || (showtimeAt !== undefined && showtimeValues.time !== ''));

  const hasFacts =
    popularPick !== null &&
    (!!popularPick.overview ||
      popularPick.genres.length > 0 ||
      popularPick.trailerUrl !== null);
  const isDeciding =
    hasFacts && overlay.destination === 'watchlist' && !wantsPickedFilm;
  const isWatchlistChanged =
    watchlistValues.priority !== INITIAL_WATCHLIST_DETAILS.priority ||
    watchlistValues.preferredFormat !==
      INITIAL_WATCHLIST_DETAILS.preferredFormat;
  const isShowtimeChanged =
    showtimeValues.date !== openedShowtimeValues.date ||
    showtimeValues.time !== openedShowtimeValues.time ||
    theatreChoice !== undefined ||
    pickedShowtime !== null ||
    ticketDraft !== null;
  const isDetailsDirty =
    selection !== null &&
    ((selection.kind === 'known' && selection.isManual) ||
      (!isDeciding && (isCalendar ? isShowtimeChanged : isWatchlistChanged)));
  const isManualDirty =
    selection === null &&
    isAddingByTitle &&
    (manualDraft.title.trim() !== '' || manualDraft.releaseDate !== '');
  const isDirty = isDetailsDirty || isManualDirty;
  const requestClose = useDiscardGuard({
    isDirty,
    onClose,
    isBusy: isSaving,
    title: 'Discard this movie?',
  });

  const getDetailsLine = () => {
    if (selection?.kind === 'search' && details.isPending)
      return 'Getting the details…';
    if (!movie) return "We couldn't load this movie's details just now.";
    const parts = [
      getReleaseLabel(movie.releaseDate, todayDay),
      movie.runtimeMinutes === null
        ? null
        : formatDuration(movie.runtimeMinutes * 60_000),
      movie.contentRating,
    ];
    return parts.filter(Boolean).join(' · ');
  };

  const saveToWatchlist = async (
    uid: string,
    key: string,
    snapshot: MovieSnapshot,
  ) => {
    const { created, restored } = await dispatch(
      addWatchlistItem({
        uid,
        movieKey: key,
        movie: snapshot,
        priority: watchlistValues.priority,
        preferredFormat:
          watchlistValues.preferredFormat === 'NONE'
            ? null
            : watchlistValues.preferredFormat,
      }),
    ).unwrap();
    addToast({
      title: restored
        ? 'Back on your watchlist'
        : created
          ? 'Added to your watchlist'
          : 'Already on your watchlist',
      description: snapshot.title,
    });
  };

  const saveToCalendar = async (
    uid: string,
    key: string,
    snapshot: MovieSnapshot,
    at: number,
  ) => {
    const viewing = await dispatch(
      addViewing({
        uid,
        movieKey: key,
        movie: snapshot,
        showtimeAt: at,
        ticket: ticketResult?.ticket ?? null,
        theatre,
        purchase: activePick ? toPurchasePlan(activePick) : null,
      }),
    ).unwrap();
    addToast({
      title:
        viewing.status === 'SEEN' ? 'Added as seen' : 'Added to your calendar',
      description: snapshot.title,
    });
  };

  const handlePickShowtime = (option: ShowtimeOption) => {
    if (!theatre) {
      return;
    }

    setPickedShowtime({ theatreId: theatre.theatreId, option });
    setPickCount((count) => count + 1);
    setShowtimeValues({
      date: toLocalDateInputValue(option.startsAt),
      time: toLocalTimeInputValue(option.startsAt),
    });
    setTicketDraft((current) =>
      current ? applyPurchaseToDraft(current, option) : current,
    );
  };

  const resetForNextMovie = (addedTitle: string) => {
    setAddedSoFar((previous) => ({
      count: (previous?.count ?? 0) + 1,
      lastTitle: addedTitle,
    }));
    setSelection(null);
    setQuery('');
    setIsAddingByTitle(false);
    setManualDraft(EMPTY_MANUAL_DRAFT);
    setTicketDraft(null);
    setTheatreChoice(undefined);
    setPickedShowtime(null);
    setPickCount(0);
    setShowtimeValues({
      date: overlay.destination === 'calendar' ? overlay.date : '',
      time: DEFAULT_SHOWTIME,
    });
    setIsSaving(false);
  };

  const dropPendingPick = (key: string) =>
    setPendingPicks((current) =>
      current.filter((pick) => pick.movieKey !== key),
    );

  const setPickPriority = (key: string, priority: WatchPriority | null) => {
    const kept = Object.fromEntries(
      Object.entries(chosenPrioritiesRef.current).filter(
        ([pickKey]) => pickKey !== key,
      ),
    );
    chosenPrioritiesRef.current =
      priority === null ? kept : { ...kept, [key]: priority };
    setChosenPriorities(chosenPrioritiesRef.current);
  };

  const writePickPriority = async (
    key: string,
    title: string,
    priority: WatchPriority,
    previous: WatchPriority | null,
  ) => {
    if (!user) {
      return;
    }

    try {
      await dispatch(
        updateWatchlistItem({
          uid: user.uid,
          movieKey: key,
          priority,
          preferredFormat:
            watchlist.find((item) => item.movieKey === key)?.preferredFormat ??
            null,
        }),
      ).unwrap();
    } catch (saveError) {
      console.error('Trailer pick priority write failed', saveError);
      if (chosenPrioritiesRef.current[key] === priority) {
        setPickPriority(key, previous);
      }
      addToast({
        title: `Couldn't change how badly you want ${title}`,
        description: getErrorMessage(saveError, 'Please try again.'),
        type: 'error',
      });
    }
  };

  const handlePickPriority = (key: string, priority: WatchPriority) => {
    const pick = trailerPicks.find((entry) => entry.movieKey === key);
    if (!pick) {
      return;
    }

    setPickPriority(key, priority);
    // A pick still saving takes the choice with it once it lands.
    if (savingPickKeysRef.current.has(key)) {
      return;
    }
    void writePickPriority(key, pick.title, priority, pick.priority);
  };

  const handleQuickPick = (result: MovieSearchResult, isListed: boolean) => {
    const existing = trailerPicks.find(
      (pick) => pick.movieKey === result.movieKey,
    );
    if (existing) {
      setOpenPick(toPickMovie(existing));
      return;
    }

    if (isListed) {
      addToast({
        title: 'Already on your watchlist',
        description: result.title,
      });
      return;
    }

    setOpenPick({
      movieKey: result.movieKey,
      title: result.title,
      posterUrl: result.posterUrl,
      year: result.year,
      releaseDate:
        'opensOn' in result ? (result as PopularMovie).opensOn : null,
      overview: result.overview ?? null,
      genres: 'genres' in result ? (result as PopularMovie).genres : [],
    });
  };

  const savePick = async (
    pickMovie: TrailerPickMovie,
    priority: WatchPriority,
  ) => {
    if (!user) {
      return;
    }

    const key = pickMovie.movieKey;
    savingPickKeysRef.current.add(key);
    setPickPriority(key, priority);
    setPickSources((current) => ({ ...current, [key]: pickMovie }));
    setPendingPicks((current) => [
      {
        movieKey: key,
        title: pickMovie.title,
        posterUrl: pickMovie.posterUrl,
        priority,
        isSaving: true,
      },
      ...current,
    ]);
    setQuery('');

    // The save never waits on the movie lookup: a theater's signal can stall it, so details are filled in after.
    const looked = queryClient.getQueryData(
      movieDetailsQueryOptions(key).queryKey,
    );
    const snapshot: MovieSnapshot = looked ?? {
      title: pickMovie.title,
      releaseDate: pickMovie.releaseDate,
      posterUrl: pickMovie.posterUrl,
      runtimeMinutes: null,
      contentRating: null,
    };
    const sentPriority = priority;

    const outcome = await dispatch(
      addWatchlistItem({
        uid: user.uid,
        movieKey: key,
        movie: snapshot,
        priority: sentPriority,
        preferredFormat: null,
      }),
    )
      .unwrap()
      .then(
        (saved) => ({ ...saved, error: null }),
        (saveError: unknown) => ({
          created: false,
          restored: false,
          error: saveError,
        }),
      );
    savingPickKeysRef.current.delete(key);
    // The held write puts the new item in the store as the add resolves, so the pending copy can go.
    dropPendingPick(key);

    if (outcome.error !== null) {
      console.error('Trailer pick save failed', outcome.error);
      setPickPriority(key, null);
      addToast({
        title: `Couldn't save ${pickMovie.title}`,
        description: getErrorMessage(outcome.error, 'Please try again.'),
        type: 'error',
      });
      return;
    }

    if (!outcome.created) {
      setPickPriority(key, null);
      addToast({
        title: outcome.restored
          ? 'Back on your watchlist'
          : 'Already on your watchlist',
        description: outcome.restored
          ? `${pickMovie.title}, as you had it before`
          : pickMovie.title,
      });
      return;
    }

    const latestPriority = chosenPrioritiesRef.current[key];
    if (latestPriority && latestPriority !== sentPriority) {
      void writePickPriority(
        key,
        pickMovie.title,
        latestPriority,
        sentPriority,
      );
    }
    if (!looked) {
      void fillPickDetails(user.uid, key);
    }
  };

  const fillPickDetails = async (uid: string, key: string) => {
    try {
      const movie = await queryClient.fetchQuery(movieDetailsQueryOptions(key));
      const isStillListed = selectActiveWatchlistItems(store.getState()).some(
        (entry) => entry.movieKey === key,
      );
      if (!isStillListed) return;

      await dispatch(
        refreshWatchlistMovie({ uid, movieKey: key, movie }),
      ).unwrap();
    } catch (detailsError) {
      reportFallback({
        key: PICK_DETAILS_FALLBACK_KEY,
        feature: 'A-List trailer picks',
        wanted: "the movie's details (release date, runtime, rating)",
        used: 'the title and poster from search, until a later refresh fills in the rest',
        reason: 'looking up or saving the movie details failed',
        cause: {
          stage: 'getMovie',
          detail: getErrorMessage(detailsError, 'Unknown error'),
        },
      });
    }
  };

  const handleRemovePick = async (key: string) => {
    const item = watchlist.find((entry) => entry.movieKey === key);
    if (!user) {
      return;
    }

    if (!item) {
      setOpenPick(null);
      setPickPriority(key, null);
      addToast({ title: 'Already off your watchlist' });
      return;
    }

    const uid = user.uid;
    setRemovingPickKey(key);
    try {
      await dispatch(removeWatchlistItem({ uid, movieKey: key })).unwrap();
      setOpenPick(null);
      setPickPriority(key, null);
      const toastId = generateUuid();
      addToast({
        id: toastId,
        title: 'Taken off your watchlist',
        description: item.movie.title,
        duration: UNDO_WINDOW_MS,
        action: {
          label: 'Undo',
          onClick: () => {
            removeToast(toastId);
            if (undonePickToasts.has(toastId)) return;

            undonePickToasts.add(toastId);
            void dispatch(
              addWatchlistItem({
                uid,
                movieKey: key,
                movie: item.movie,
                priority: item.priority,
                preferredFormat: item.preferredFormat,
              }),
            )
              .unwrap()
              .then((saved) => {
                if (!saved.created) {
                  addToast({
                    title: saved.restored
                      ? 'Back on your watchlist'
                      : 'Already on your watchlist',
                    description: item.movie.title,
                  });
                  return;
                }
                if (item.movie.runtimeMinutes === null) {
                  void fillPickDetails(uid, key);
                }
              })
              .catch((undoError: unknown) => {
                console.error('Trailer pick undo failed', undoError);
                addToast({
                  title: `Couldn't put ${item.movie.title} back`,
                  description: getErrorMessage(undoError, 'Please try again.'),
                  type: 'error',
                });
              });
          },
        },
      });
    } catch (removeError) {
      console.error('Trailer pick removal failed', removeError);
      addToast({
        title: 'Unable to take it off',
        description: getErrorMessage(removeError, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setRemovingPickKey(null);
    }
  };

  const handleAdd = async (keepGoing: boolean) => {
    if (!user || !movieKey || !movie || !canSave) {
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      if (isCalendar && showtimeAt !== undefined) {
        await saveToCalendar(user.uid, movieKey, movie, showtimeAt);
      } else {
        await saveToWatchlist(user.uid, movieKey, movie);
      }
      if (keepGoing) {
        resetForNextMovie(movie.title);
      } else {
        onClose();
      }
    } catch (addError) {
      setError(getErrorMessage(addError, 'Unable to save this movie.'));
      setIsSaving(false);
    }
  };

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (wantsPickedFilm) {
      setWantsPickedFilm(false);
      return;
    }
    setSelection(null);
    setIsSynopsisOpen(false);
    setWatchlistValues(INITIAL_WATCHLIST_DETAILS);
    setError(null);
  };

  const requestBack = useDiscardGuard({
    isDirty: onBack
      ? isDirty
      : !wantsPickedFilm && !isCalendar && isWatchlistChanged,
    onClose: handleBack,
    isBusy: isSaving,
    title: 'Discard this movie?',
  });

  useBackStep(selection !== null || isAddingByTitle, () =>
    selection !== null ? requestBack() : setIsAddingByTitle(false),
  );

  const getContent = () => {
    if (selection === null && isAddingByTitle) {
      return (
        <ManualMovieForm
          draft={manualDraft}
          onDraftChange={setManualDraft}
          onCancel={() => setIsAddingByTitle(false)}
          onContinue={(manualKey, manualMovie) =>
            setSelection({
              kind: 'known',
              movieKey: manualKey,
              movie: manualMovie,
              isManual: true,
            })
          }
        />
      );
    }

    if (selection === null) {
      const picker = (
        <MoviePicker
          query={query}
          onQueryChange={setQuery}
          showWatchlist={isCalendar}
          showPopular={!isPast}
          isDisabled={isSaving}
          savingKeys={trailerPicks.map((pick) => pick.movieKey)}
          onPick={(result, isListed) =>
            isQuick
              ? handleQuickPick(result, isListed)
              : setSelection({ kind: 'search', result })
          }
          onPickWatchlistItem={(item) =>
            setSelection({
              kind: 'known',
              movieKey: item.movieKey,
              movie: item.movie,
              isManual: false,
            })
          }
          onAddByTitle={() => {
            setManualDraft((draft) =>
              draft.title ? draft : { ...draft, title: query.trim() },
            );
            setIsAddingByTitle(true);
          }}
        />
      );

      return isQuick ? (
        <div className='space-y-3'>
          {trailerPicks.length > 0 && (
            <TrailerPicksList
              picks={trailerPicks}
              onOpen={(key) => {
                const pick = trailerPicks.find(
                  (entry) => entry.movieKey === key,
                );
                if (pick) setOpenPick(toPickMovie(pick));
              }}
            />
          )}
          {openPick !== null && (
            <TrailerPickSheet
              movie={openPick}
              priority={openPickEntry?.priority ?? null}
              isSaving={openPickEntry?.isSaving ?? false}
              isRemoving={removingPickKey === openPick.movieKey}
              todayDay={todayDay}
              onChoose={(priority) => {
                if (openPickEntry) {
                  handlePickPriority(openPick.movieKey, priority);
                  return;
                }
                setOpenPick(null);
                const listed = watchlist.find(
                  (item) => item.movieKey === openPick.movieKey,
                );
                if (listed) {
                  void writePickPriority(
                    listed.movieKey,
                    listed.movie.title,
                    priority,
                    listed.priority,
                  );
                  addToast({
                    title: 'Already on your watchlist',
                    description: `${listed.movie.title} is now ${WATCH_PRIORITY_LABELS[priority]}`,
                  });
                  return;
                }
                void savePick(openPick, priority);
              }}
              onRemove={() => void handleRemovePick(openPick.movieKey)}
              onClose={() => setOpenPick(null)}
            />
          )}
          <p className='text-muted-foreground text-sm'>
            {trailerPicks.length === 0
              ? 'Tap the movie you just saw a trailer for.'
              : 'Saw another one? Tap it to save it too.'}
          </p>
          {picker}
        </div>
      ) : (
        picker
      );
    }

    const rewatchNote =
      isCalendar && movieKey ? getRewatchNote(seenCounts[movieKey] ?? 0) : null;
    const isManual = selection.kind === 'known' && selection.isManual;
    const getBackLabel = () => {
      if (onBack) return 'Back to movie';
      if (isManual || wantsPickedFilm) return 'Back';
      return 'Back to results';
    };

    return (
      <div className='space-y-4'>
        {title === undefined && (
          <Button
            type='button'
            rounded='full'
            variant='link'
            size='sm'
            className='gap-1 px-0'
            onClick={requestBack}
          >
            <ChevronLeft className='h-4 w-4' /> {getBackLabel()}
          </Button>
        )}
        <div className='flex gap-3'>
          <span className='h-30 w-20 shrink-0 overflow-hidden rounded-xl shadow-sm'>
            <PosterCover
              title={movie?.title ?? fallbackTitle}
              posterUrl={movie?.posterUrl ?? fallbackPoster}
            />
          </span>
          <div className='min-w-0 space-y-1'>
            <p className='font-semibold'>{movie?.title ?? fallbackTitle}</p>
            <p className='text-muted-foreground text-sm'>{getDetailsLine()}</p>
            {popularPick !== null && popularPick.genres.length > 0 && (
              <p className='text-muted-foreground text-sm'>
                {popularPick.genres.join(' · ')}
              </p>
            )}
            {rewatchNote && (
              <p className='text-primary text-sm'>{rewatchNote}</p>
            )}
            {(trailerUrl || canLookUpTrailer) && (
              <div className='min-h-10'>
                {trailerUrl && (
                  <Button
                    href={trailerUrl}
                    target='_blank'
                    rel='noopener noreferrer'
                    variant='tertiary'
                    size='sm'
                    rounded='full'
                    aria-label='Watch trailer on YouTube'
                    className='border-border min-h-10 gap-1.5 border py-1'
                  >
                    <Play className='h-4 w-4' aria-hidden='true' />
                    {isPhone ? 'Watch trailer' : 'Watch trailer on YouTube'}
                    <ExternalLink className='h-3.5 w-3.5' aria-hidden='true' />
                  </Button>
                )}
                {hasTrailerFailed && (
                  <p className='text-muted-foreground text-sm'>
                    Couldn’t look for a trailer just now.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
        {overview && (
          <div>
            <p
              className={
                isSynopsisOpen || overview.length <= SYNOPSIS_FOLD_CHARS
                  ? 'text-sm'
                  : 'line-clamp-4 text-sm'
              }
            >
              {overview}
            </p>
            {overview.length > SYNOPSIS_FOLD_CHARS && (
              <ShowMoreButton
                isOpen={isSynopsisOpen}
                onClick={() => setIsSynopsisOpen((current) => !current)}
              >
                {isSynopsisOpen ? 'Show less' : 'Read more'}
              </ShowMoreButton>
            )}
          </div>
        )}
        {isCalendar ? (
          <Form
            key={`pick-${pickCount}`}
            id='a-list-add-viewing'
            form={SHOWTIME_FIELDS}
            initialData={showtimeValues}
            columns={2}
            spacing='normal'
            onDataChange={(data) => setShowtimeValues(data as ShowtimeValues)}
          />
        ) : (
          !isDeciding && (
            <WatchlistDetailsFields
              values={watchlistValues}
              onChange={setWatchlistValues}
            />
          )
        )}
        {isCalendar && (
          <TheaterPills
            label='📍 Which theater?'
            value={theatre}
            onChange={setTheatreChoice}
          />
        )}
        {isCalendar && !isPast && !theatre && theatres.length > 0 && (
          <p className='text-muted-foreground text-sm'>
            Pick a theater to see showtimes and prices.
          </p>
        )}
        {isCalendar && !isPast && theatre && movie && (
          <ShowtimePicker
            theatre={theatre}
            dateKey={showtimeValues.date}
            showingAt={showtimeAt ?? null}
            title={movie.title}
            now={now}
            selectedShowtimeId={activePick?.showtimeId ?? null}
            onPick={handlePickShowtime}
            onLinked={setTheatreChoice}
            isTypedTitle={movieKey?.startsWith('manual-') ?? false}
          />
        )}
        {isCalendar && (
          <div className='space-y-3'>
            <div>
              <p className='font-medium'>🎟️ Already bought your ticket?</p>
              <p className='text-muted-foreground text-sm'>
                Add what you paid and your savings count right away.
              </p>
            </div>
            <div className='flex gap-2'>
              <Pill
                emoji='💳'
                isSelected={ticketDraft !== null}
                onClick={() =>
                  setTicketDraft((current) => {
                    if (current) return current;
                    const initial = getInitialTicketDraft(null);
                    return activePick
                      ? applyPurchaseToDraft(initial, activePick)
                      : initial;
                  })
                }
              >
                Yes, I paid
              </Pill>
              <Pill
                emoji='🕒'
                isSelected={ticketDraft === null}
                onClick={() => setTicketDraft(null)}
              >
                Not yet
              </Pill>
            </div>
            {ticketDraft && (
              <div className='bg-muted/50 space-y-3 rounded-2xl p-4'>
                <p className='flex gap-1.5 font-medium'>
                  <span className='w-5 shrink-0 text-center' aria-hidden='true'>
                    🎟️
                  </span>
                  Ticket details
                </p>
                <TicketFields
                  key={`pick-${pickCount}`}
                  draft={ticketDraft}
                  onChange={setTicketDraft}
                  theatre={theatre}
                />
              </div>
            )}
          </div>
        )}
        {isNotYetShown && (
          <p className='text-destructive text-sm'>
            These are movies you've already seen, so pick a showing that has
            already ended.
          </p>
        )}
        {isBeforeStart && membership && (
          <p className='text-destructive text-sm'>
            Your membership started {formatDateUTC(membership.startDate)}, so
            pick that day or later.
          </p>
        )}
        {error && <p className='text-destructive text-sm'>{error}</p>}
        <ModalFooterActions
          rightActions={
            isPast ? (
              <>
                <Button
                  type='button'
                  rounded='full'
                  variant='secondary'
                  disabled={!canSave || isSaving}
                  onClick={() => void handleAdd(false)}
                >
                  Add & finish
                </Button>
                <Button
                  type='button'
                  rounded='full'
                  loading={isSaving}
                  disabled={!canSave || isSaving}
                  onClick={() => void handleAdd(true)}
                >
                  Add + another
                </Button>
              </>
            ) : (
              <>
                {!isDeciding && (
                  <Button
                    type='button'
                    rounded='full'
                    variant='secondary'
                    disabled={isSaving}
                    onClick={requestClose}
                  >
                    Cancel
                  </Button>
                )}
                <Button
                  type='button'
                  rounded='full'
                  loading={isSaving}
                  disabled={
                    isDeciding ? details.isPending : !canSave || isSaving
                  }
                  onClick={() =>
                    isDeciding
                      ? setWantsPickedFilm(true)
                      : void handleAdd(false)
                  }
                >
                  {isDeciding ? 'I want to see this' : 'Add'}
                </Button>
              </>
            )
          }
        />
        {hasTrailerFailed && (
          <DebugDetails
            message={getErrorMessage(trailer.error, 'Unknown error')}
            facts={['getMovieTrailer', `Movie: ${searchedKey}`]}
          />
        )}
      </div>
    );
  };

  const getHeader = () => {
    if (selection !== null)
      return {
        label:
          (selection.kind === 'known' && selection.isManual) || wantsPickedFilm
            ? 'Back'
            : 'Back to results',
        onClick: requestBack,
      };
    if (isAddingByTitle)
      return {
        label: 'Back to search',
        onClick: () => setIsAddingByTitle(false),
      };
    return { label: title ?? '', onClick: requestClose };
  };

  const header = getHeader();

  useEffect(() => {
    if (stepBackRef) stepBackRef.current = header.onClick;
  });

  useEffect(() => {
    if (!closeRef) return;
    closeRef.current = requestClose;
    return () => {
      closeRef.current = null;
    };
  });

  return (
    <>
      {title !== undefined && (
        <SubviewHeader title={header.label} onBack={header.onClick} />
      )}
      {addedSoFar && (
        <PastMoviesStrip
          count={addedSoFar.count}
          lastTitle={addedSoFar.lastTitle}
        />
      )}
      {getContent()}
    </>
  );
}
