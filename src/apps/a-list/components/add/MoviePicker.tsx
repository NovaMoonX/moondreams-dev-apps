import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useQuery } from '@tanstack/react-query';
import { FirebaseError } from 'firebase/app';
import { useState } from 'react';

import CantFindItButton from '@/components/CantFindItButton';
import HelpTip from '@/components/HelpTip';
import SearchInput from '@/components/SearchInput';
import ShowMoreButton from '@/components/ShowMoreButton';
import { DEBOUNCE_MS, useDebouncedValue } from '@/hooks/useDebounce';
import { useAppSelector } from '@/store';
import { formatDateUTC } from '@/utils/formatUtils';
import { normalizeString } from '@/utils/stringUtils';
import PosterCover from '@apps/a-list/components/shared/PosterCover';
import {
  MOVIE_SEARCH_MIN_CHARS,
  WATCH_PRIORITY_LABELS,
} from '@apps/a-list/constants';
import {
  movieSearchQueryOptions,
  popularMoviesQueryOptions,
} from '@apps/a-list/queries/movieQueries';
import {
  selectSeenCountByMovieKey,
  selectActiveWatchlistItems,
} from '@apps/a-list/store/selectors';
import type {
  MovieSearchResult,
  PopularMovie,
  WatchlistItem,
} from '@apps/a-list/types';

const POPULAR_COLLAPSED_COUNT = 8;
const WATCHLIST_COLLAPSED_COUNT = 5;
const WATCHLIST_FOLD_MIN = 9;

const popularHelp = (
  <>
    <p>
      Movies playing in US theaters now or opening soon, most popular first.
    </p>
    <p>
      <strong>Left out:</strong> anything already on your watchlist, seen or
      not, so you won't see it twice.
    </p>
  </>
);

interface MoviePickerProps {
  query: string;
  onQueryChange: (query: string) => void;
  /** `isListed` is true when the film is already on the watchlist, by key or by title and year. */
  onPick: (movie: MovieSearchResult | PopularMovie, isListed: boolean) => void;
  onPickWatchlistItem: (item: WatchlistItem) => void;
  onAddByTitle: () => void;
  /** Calendar adds pick from the watchlist first; watchlist adds search the movie database only. */
  showWatchlist: boolean;
  /** What is in theaters or opening soon, offered while the field is empty; off where it is the wrong data (logging films already seen). */
  showPopular: boolean;
  /** Blocks every row while a pick is being saved, so a double tap can't save twice. */
  isDisabled?: boolean;
  /** Films being saved right now, treated as already on the watchlist. */
  savingKeys?: string[];
}

function MoviePicker({
  query,
  onQueryChange,
  onPick,
  onPickWatchlistItem,
  onAddByTitle,
  showWatchlist,
  showPopular,
  isDisabled = false,
  savingKeys = [],
}: MoviePickerProps) {
  const watchlist = useAppSelector(selectActiveWatchlistItems);
  const seenCounts = useAppSelector(selectSeenCountByMovieKey);
  const debouncedQuery = useDebouncedValue(
    query.trim(),
    DEBOUNCE_MS.autocomplete,
  );
  const canSearch = debouncedQuery.length >= MOVIE_SEARCH_MIN_CHARS;
  const search = useQuery({
    ...movieSearchQueryOptions(debouncedQuery),
    enabled: canSearch,
  });
  const popular = useQuery({
    ...popularMoviesQueryOptions(),
    enabled: showPopular,
  });
  const [isPopularOpen, setIsPopularOpen] = useState(false);
  const [isWatchlistOpen, setIsWatchlistOpen] = useState(false);
  const normalizedQuery = normalizeString(query);
  // An empty search shows what's still unseen; typing searches the whole list, so a rewatch can be picked.
  const isWatchlistMatch = (item: WatchlistItem) => {
    if (!showWatchlist) return false;
    if (normalizedQuery === '') return !seenCounts[item.movieKey];
    return normalizeString(item.movie.title).includes(normalizedQuery);
  };
  const watchlistMatches = watchlist.filter(isWatchlistMatch);
  // The same film can be saved under another provider's key, so title and year count as the same movie too.
  const getIdentity = (title: string, year: number | null) =>
    `${normalizeString(title)}|${year ?? ''}`;
  const getIdentities = (items: WatchlistItem[]) =>
    new Set(
      items.map((item) =>
        getIdentity(
          item.movie.title,
          item.movie.releaseDate === null
            ? null
            : new Date(item.movie.releaseDate).getUTCFullYear(),
        ),
      ),
    );
  const listedKeys = new Set([
    ...watchlist.map((item) => item.movieKey),
    ...savingKeys,
  ]);
  const listedIdentities = getIdentities(watchlist);
  const watchlistKeys = new Set(watchlistMatches.map((item) => item.movieKey));
  const shownIdentities = getIdentities(watchlistMatches);
  // A hand-typed film often has no date, so a list entry without a year matches on title alone.
  const undatedTitles = new Set(
    watchlist
      .filter((item) => item.movie.releaseDate === null)
      .map((item) => normalizeString(item.movie.title)),
  );
  const isListed = (movie: MovieSearchResult) =>
    listedKeys.has(movie.movieKey) ||
    listedIdentities.has(getIdentity(movie.title, movie.year)) ||
    undatedTitles.has(normalizeString(movie.title));
  const results = (search.data ?? []).filter(
    (movie) =>
      !watchlistKeys.has(movie.movieKey) &&
      !shownIdentities.has(getIdentity(movie.title, movie.year)),
  );
  // Popular films fill the empty field only; the ones already on the watchlist are left out.
  const popularResults =
    showPopular && query.trim() === ''
      ? (popular.data ?? []).filter((movie) => !isListed(movie))
      : [];
  const isSearchResting =
    search.error instanceof FirebaseError &&
    (search.error.code === 'functions/resource-exhausted' ||
      search.error.code === 'functions/failed-precondition');

  const trimmedQuery = query.trim();
  const watchlistShown =
    isWatchlistOpen || watchlistMatches.length < WATCHLIST_FOLD_MIN
      ? watchlistMatches
      : watchlistMatches.slice(0, WATCHLIST_COLLAPSED_COUNT);
  const isEverythingListed =
    showPopular &&
    trimmedQuery === '' &&
    popular.isSuccess &&
    popular.data.length > 0 &&
    popularResults.length === 0;
  const popularShown = isPopularOpen
    ? popularResults
    : popularResults.slice(0, POPULAR_COLLAPSED_COUNT);
  const isPopularLoading =
    showPopular && trimmedQuery === '' && popular.isPending;

  const hasQuery = trimmedQuery.length >= MOVIE_SEARCH_MIN_CHARS;
  // Results belong to the query that fetched them, so they never outlive the text that asked for them.
  const visibleResults = hasQuery ? results : [];
  const hasItems =
    watchlistMatches.length > 0 ||
    visibleResults.length > 0 ||
    popularResults.length > 0 ||
    isEverythingListed;

  const getEmptyState = () => {
    if (hasItems) return null;
    if (isPopularLoading) return null;
    if (trimmedQuery === '')
      return {
        emoji: '🍿',
        title: 'What are we watching?',
        body: 'Search by title to find a movie.',
        offerManual: false,
      };
    if (!hasQuery)
      return {
        emoji: '🔎',
        title: 'Keep typing',
        body: `Give us at least ${MOVIE_SEARCH_MIN_CHARS} letters to search with.`,
        offerManual: false,
      };
    // The debounce or the request hasn't caught up with what is typed.
    if (!canSearch || debouncedQuery !== trimmedQuery || search.isPending)
      return {
        emoji: '🎞️',
        title: 'Searching…',
        body: null,
        offerManual: false,
      };
    if (isSearchResting)
      return {
        emoji: '😴',
        title: 'Movie search is resting for today',
        body: 'You can still add a movie by its title.',
        offerManual: true,
      };
    if (search.error)
      return {
        emoji: '🛠️',
        title: "Search isn't available right now",
        body: 'You can still add a movie by its title.',
        offerManual: true,
      };
    return {
      emoji: '🤔',
      title: `No movies match “${trimmedQuery}”`,
      body: 'Check the spelling, or add it yourself.',
      offerManual: true,
    };
  };

  const emptyState = getEmptyState();

  const renderRow = (
    key: string,
    title: string,
    posterUrl: string | null,
    detail: string | null,
    onClick: () => void,
  ) => (
    <li key={key}>
      <Button
        type='button'
        variant='tertiary'
        size='stripped'
        onClick={onClick}
        disabled={isDisabled}
        className='text-foreground! hover:bg-muted h-auto w-full justify-start gap-3 rounded-2xl px-2 py-2 text-left'
      >
        <span className='h-14 w-10 shrink-0 overflow-hidden rounded-lg shadow-sm'>
          <PosterCover title={title} posterUrl={posterUrl} compact />
        </span>
        <span className='min-w-0'>
          <span className='block truncate font-medium'>{title}</span>
          {detail && (
            <span className='text-muted-foreground block text-xs'>
              {detail}
            </span>
          )}
        </span>
      </Button>
    </li>
  );

  return (
    <div className='space-y-3'>
      <SearchInput
        autoFocus
        placeholder='Search movies or your watchlist'
        value={query}
        onChange={onQueryChange}
      />
      {watchlistMatches.length > 0 && (
        <div className='space-y-1'>
          <h3 className='text-muted-foreground text-xs font-semibold tracking-wide uppercase'>
            On your watchlist
          </h3>
          <ul className='space-y-0.5'>
            {watchlistShown.map((item) =>
              renderRow(
                item.movieKey,
                item.movie.title,
                item.movie.posterUrl,
                [
                  item.movie.releaseDate === null
                    ? null
                    : formatDateUTC(item.movie.releaseDate),
                  WATCH_PRIORITY_LABELS[item.priority],
                ]
                  .filter(Boolean)
                  .join(' · '),
                () => onPickWatchlistItem(item),
              ),
            )}
          </ul>
          {watchlistMatches.length >= WATCHLIST_FOLD_MIN && (
            <ShowMoreButton
              isOpen={isWatchlistOpen}
              onClick={() => setIsWatchlistOpen((current) => !current)}
            >
              {isWatchlistOpen
                ? 'Show fewer'
                : `Show all ${watchlistMatches.length}`}
            </ShowMoreButton>
          )}
        </div>
      )}
      {isPopularLoading && watchlistMatches.length === 0 && (
        <p className='text-muted-foreground py-6 text-center text-sm'>
          Looking up what's playing…
        </p>
      )}
      {emptyState && (
        <div className='space-y-3 py-8 text-center'>
          <p className='text-5xl' aria-hidden='true'>
            {emptyState.emoji}
          </p>
          <div className='space-y-1'>
            <p className='font-semibold'>{emptyState.title}</p>
            {emptyState.body && (
              <p className='text-muted-foreground text-sm'>{emptyState.body}</p>
            )}
          </div>
          {emptyState.offerManual && (
            <CantFindItButton onClick={onAddByTitle}>
              Can't find it? Add it by title
            </CantFindItButton>
          )}
        </div>
      )}
      {popularResults.length > 0 && (
        <div className='space-y-1'>
          <div className='flex items-center gap-1'>
            <h3 className='text-muted-foreground text-xs font-semibold tracking-wide uppercase'>
              In theaters and coming soon
            </h3>
            <HelpTip title='In theaters and coming soon' placement='bottom'>
              {popularHelp}
            </HelpTip>
          </div>
          <ul className='space-y-0.5'>
            {popularShown.map((movie) =>
              renderRow(
                movie.movieKey,
                movie.title,
                movie.posterUrl,
                movie.opensOn === null
                  ? 'In theaters'
                  : `Opens ${formatDateUTC(movie.opensOn)}`,
                () => onPick(movie, false),
              ),
            )}
          </ul>
          {popularResults.length > POPULAR_COLLAPSED_COUNT && (
            <ShowMoreButton
              isOpen={isPopularOpen}
              onClick={() => setIsPopularOpen((current) => !current)}
            >
              {isPopularOpen
                ? 'Show fewer'
                : `Show all ${popularResults.length}`}
            </ShowMoreButton>
          )}
        </div>
      )}
      {isEverythingListed && (
        <div className='space-y-1'>
          <div className='flex items-center gap-1'>
            <h3 className='text-muted-foreground text-xs font-semibold tracking-wide uppercase'>
              In theaters and coming soon
            </h3>
            <HelpTip title='In theaters and coming soon' placement='bottom'>
              {popularHelp}
            </HelpTip>
          </div>
          <p className='text-muted-foreground px-2 py-2 text-sm'>
            Everything playing or opening soon is already on your watchlist.
          </p>
        </div>
      )}
      {visibleResults.length > 0 && (
        <div className='space-y-1'>
          <h3 className='text-muted-foreground text-xs font-semibold tracking-wide uppercase'>
            From search
          </h3>
          <ul className='space-y-0.5'>
            {visibleResults.map((movie) =>
              renderRow(
                movie.movieKey,
                movie.title,
                movie.posterUrl,
                [
                  movie.year,
                  isListed(movie) ? 'On your watchlist' : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || null,
                () => onPick(movie, isListed(movie)),
              ),
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

export default MoviePicker;
