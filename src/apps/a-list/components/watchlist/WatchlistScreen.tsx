import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useQuery } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';

import SearchInput from '@/components/SearchInput';
import SortControl, { type SortOrder } from '@/components/SortControl';
import SectionHeader from '@/components/SectionHeader';
import { useKeptHeight } from '@/hooks/useKeptHeight';
import { useNow } from '@/hooks/useNow';
import { devicePushQueryOptions } from '@/lib/notifications/notificationsQueries';
import { useAppSelector } from '@/store';
import {
  fromDateInputValue,
  toLocalDateInputValue,
} from '@/utils/dateInputUtils';
import { normalizeString } from '@/utils/stringUtils';
import SectionDivider from '@/components/SectionDivider';
import OpeningAlertsOptIn from '@apps/a-list/components/alerts/OpeningAlertsOptIn';
import LinkedMovies from '@apps/a-list/components/watchlist/LinkedMovies';
import WatchlistFilters from '@apps/a-list/components/watchlist/WatchlistFilters';
import WatchlistRow from '@apps/a-list/components/watchlist/WatchlistRow';
import {
  WATCH_PRIORITIES,
  WATCHLIST_SORT_OPTIONS,
  WATCHLIST_SORT_ORDERS,
} from '@apps/a-list/constants';
import { useAListOverlay } from '@apps/a-list/hooks/useAListOverlay';
import {
  selectOpeningRows,
  selectWatchlistRows,
} from '@apps/a-list/store/selectors';
import type {
  MembershipProfile,
  WatchlistFilter,
  WatchlistSort,
} from '@apps/a-list/types';
import { getLinkedNote } from '@apps/a-list/utils/linkedNote';
import type { WatchlistRowData } from '@apps/a-list/utils/watchlistRows';

const titleCollator = new Intl.Collator();

interface WatchlistScreenProps {
  membership: MembershipProfile;
  /** The movies a tapped notification was about; empty for the whole list. */
  linkedMovieKeys: string[];
  /** The Friday that notification's seven days start on, "YYYY-MM-DD". */
  linkedWeek: string | null;
  onClearLink: () => void;
}

function WatchlistScreen({
  membership,
  linkedMovieKeys,
  linkedWeek,
  onClearLink,
}: WatchlistScreenProps) {
  const { openOverlay } = useAListOverlay();
  const now = useNow();
  const allRows = useAppSelector((state) => selectWatchlistRows(state, now));
  const rows = allRows.filter((row) => !row.isArchived);
  const archivedRows = allRows.filter((row) => row.isArchived);
  const openingRows = useAppSelector((state) => selectOpeningRows(state, now));
  const [filters, setFilters] = useState<WatchlistFilter[]>([]);
  const [query, setQuery] = useState('');
  const [chosenSort, setSort] = useState<WatchlistSort>('default');
  const [order, setOrder] = useState<SortOrder>('natural');
  const sort = allRows.length > 1 ? chosenSort : 'default';
  const todayDay = fromDateInputValue(toLocalDateInputValue(now)) ?? 0;

  const toggleFilter = (filter: WatchlistFilter) =>
    setFilters((current) => {
      if (current.includes(filter))
        return current.filter((candidate) => candidate !== filter);
      if (filter === 'archived') return [filter];
      return [
        ...current.filter((candidate) => candidate !== 'archived'),
        filter,
      ];
    });

  const canReset =
    filters.length > 0 ||
    query.trim() !== '' ||
    chosenSort !== 'default' ||
    order !== 'natural';
  const resetAll = () => {
    setFilters([]);
    setQuery('');
    setSort('default');
    setOrder('natural');
  };

  const alerts = membership.openingAlerts ?? null;
  // Turning it on saves at once, and its sheet still has "You're set" to say.
  const [isOffered] = useState(alerts === null);
  const canOfferAlerts =
    isOffered &&
    alerts?.isOn !== false &&
    rows.length > 0 &&
    query.trim() === '' &&
    filters.length === 0;
  const isDeviceRead =
    useQuery(devicePushQueryOptions(membership.uid)).data !== undefined;
  const { ref: offerRef, minHeight: offerMinHeight } = useKeptHeight(
    'a-list:openings-offer-height',
    isDeviceRead,
  );

  const daysByMovie = Object.fromEntries(
    openingRows.map((row) => [row.item.movieKey, row.daysUntil]),
  );

  const compareRows = (
    left: WatchlistRowData,
    right: WatchlistRowData,
  ): number => {
    const direction = order === 'reversed' ? -1 : 1;
    if (sort === 'title')
      return (
        direction *
        titleCollator.compare(left.item.movie.title, right.item.movie.title)
      );
    if (sort === 'addedAt')
      return direction * (right.item.createdAt - left.item.createdAt);
    const leftRelease = left.item.movie.releaseDate;
    const rightRelease = right.item.movie.releaseDate;
    if (leftRelease === null || rightRelease === null)
      return Number(leftRelease === null) - Number(rightRelease === null);
    return direction * (rightRelease - leftRelease);
  };

  // Rows arrive in priority order. Seen movies only show under the Seen pill; every other pill narrows whichever side is showing.
  const getVisibleRows = (): WatchlistRowData[] => {
    const priorities = filters.filter((filter) =>
      WATCH_PRIORITIES.includes(filter as (typeof WATCH_PRIORITIES)[number]),
    );
    const isOpeningOn = filters.includes('opening');
    const isSeenOn = filters.includes('seen');
    const isArchivedOn = filters.includes('archived');
    const normalizedQuery = normalizeString(query);
    if (isArchivedOn) {
      const archived = archivedRows.filter(
        (row) =>
          normalizeString(row.item.movie.title).includes(normalizedQuery) &&
          (priorities.length === 0 ||
            (priorities as string[]).includes(row.item.priority)),
      );
      const result =
        sort === 'default'
          ? [...archived].sort(
              (left, right) =>
                (right.item.archivedAt ?? 0) - (left.item.archivedAt ?? 0),
            )
          : [...archived].sort(compareRows);
      return result;
    }
    const matches = rows.filter(
      (row) =>
        normalizeString(row.item.movie.title).includes(normalizedQuery) &&
        (!isOpeningOn || row.item.movieKey in daysByMovie) &&
        row.isSeen === isSeenOn &&
        (priorities.length === 0 ||
          (priorities as string[]).includes(row.item.priority)),
    );

    if (sort !== 'default') return [...matches].sort(compareRows);
    if (isOpeningOn) {
      return [...matches].sort(
        (left, right) =>
          daysByMovie[left.item.movieKey] - daysByMovie[right.item.movieKey],
      );
    }
    if (isSeenOn) {
      return [...matches].sort(
        (left, right) => (right.lastWatchedAt ?? 0) - (left.lastWatchedAt ?? 0),
      );
    }
    return matches;
  };

  const visibleRows = getVisibleRows();

  // With no filters on, what opens soon sits above everything else, each under its own divider.
  const getSections = () => {
    const opening = visibleRows.filter(
      (row) => row.item.movieKey in daysByMovie,
    );
    if (filters.length > 0 || sort !== 'default' || opening.length === 0)
      return [{ label: null, rows: visibleRows }];
    return [
      {
        label: 'Opening soon',
        rows: [...opening].sort(
          (left, right) =>
            daysByMovie[left.item.movieKey] - daysByMovie[right.item.movieKey],
        ),
      },
      {
        label: 'Everything else',
        rows: visibleRows.filter((row) => !(row.item.movieKey in daysByMovie)),
      },
    ].filter(({ rows: sectionRows }) => sectionRows.length > 0);
  };

  const sections = getSections();

  const renderRows = (
    sectionRows: WatchlistRowData[],
    getNote?: (row: WatchlistRowData) => string | null,
  ) => (
    <ul className='space-y-3'>
      {sectionRows.map((row) => (
        <li key={row.item.movieKey}>
          <Button
            type='button'
            variant='tertiary'
            size='stripped'
            aria-label={`Open ${row.item.movie.title}`}
            className='text-foreground! h-auto w-full justify-start rounded-2xl text-left font-normal'
            onClick={() =>
              openOverlay({
                kind: 'watchlistItem',
                movieKey: row.item.movieKey,
                linkedWeek: getNote ? linkedWeek : null,
              })
            }
          >
            <WatchlistRow
              row={row}
              todayDay={todayDay}
              daysUntil={daysByMovie[row.item.movieKey]}
              note={getNote?.(row)}
            />
          </Button>
        </li>
      ))}
    </ul>
  );

  const getEmptyState = () => {
    const typed = query.trim();
    if (filters.includes('archived') && typed === '')
      return {
        emoji: '🗄️',
        title: 'Nothing archived',
        body: 'Movies you set aside, with the reason, show up here.',
      };
    if (
      rows.length === 0 &&
      archivedRows.length > 0 &&
      !filters.includes('archived')
    )
      return {
        emoji: '🗄️',
        title: 'Your watchlist is clear',
        body: 'Everything is archived. Find it under the Archived pill, or add something new.',
      };
    if (rows.length === 0)
      return {
        emoji: '🎬',
        title: 'Your watchlist is empty',
        body: "Add the movies you can't wait to see and they'll line up here.",
      };
    if (typed !== '')
      return {
        emoji: '🔎',
        title: `Nothing matches "${typed}"`,
        body:
          filters.length > 0
            ? 'Try a different title, or loosen the filters.'
            : 'Check the spelling, or try fewer letters.',
      };
    if (filters.includes('seen'))
      return {
        emoji: '🍿',
        title: 'Nothing watched yet',
        body: "Movies you've seen show up here once they're marked seen.",
      };
    if (filters.includes('opening'))
      return {
        emoji: '🎟️',
        title: 'Nothing opening soon',
        body: "When a movie on your list is about to hit theaters, it'll land here.",
      };
    if (filters.length > 0)
      return {
        emoji: '🌙',
        title: 'Nothing fits those filters',
        body: 'Try fewer filters to see more of your list.',
      };
    if (rows.every((row) => row.isSeen))
      return {
        emoji: '🎉',
        title: "You've seen everything on your list",
        body: "Add more movies you're excited about, or find your past watches under Seen.",
      };
    return {
      emoji: '🎬',
      title: 'Nothing here right now',
      body: 'Check back once something new lands on your list.',
    };
  };

  const emptyState = getEmptyState();
  const linkedRows = linkedMovieKeys.flatMap(
    (key) => allRows.find((row) => row.item.movieKey === key) ?? [],
  );

  return (
    <section className='space-y-4'>
      <SectionHeader
        title='Watchlist'
        action={
          <Button
            type='button'
            size='sm'
            rounded='full'
            onClick={() =>
              openOverlay({ kind: 'add', destination: 'watchlist' })
            }
          >
            + Add
          </Button>
        }
      />
      {linkedMovieKeys.length > 0 ? (
        <LinkedMovies
          rows={linkedRows}
          goneCount={linkedMovieKeys.length - linkedRows.length}
          renderRows={(linked) =>
            renderRows(linked, (row) => getLinkedNote(row, linkedWeek, now))
          }
          onShowAll={onClearLink}
        />
      ) : (
        <>
          {canOfferAlerts && (
            <div
              ref={offerRef}
              className={
                offerMinHeight === undefined ? 'empty:hidden' : undefined
              }
              style={{ minHeight: offerMinHeight }}
            >
              <OpeningAlertsOptIn
                membership={membership}
                title='Hear when your movies open'
                canDecline
              />
            </div>
          )}
          {allRows.length > 0 && (
            <div className='flex items-center gap-2'>
              <div className='min-w-0 flex-1'>
                <SearchInput
                  placeholder='Search watchlist'
                  value={query}
                  onChange={setQuery}
                />
              </div>
              {allRows.length > 1 && (
                <SortControl
                  label='Sort your watchlist'
                  options={WATCHLIST_SORT_OPTIONS}
                  value={sort}
                  defaultValue='default'
                  onChange={(next) => {
                    setSort(next);
                    setOrder('natural');
                  }}
                  getOrderOptions={(value) =>
                    WATCHLIST_SORT_ORDERS[value] ?? null
                  }
                  order={order}
                  onOrderChange={setOrder}
                />
              )}
            </div>
          )}
          <WatchlistFilters
            value={filters}
            openingCount={openingRows.length}
            archivedCount={archivedRows.length}
            canReset={canReset}
            onToggle={toggleFilter}
            onReset={resetAll}
          />
          {visibleRows.length === 0 ? (
            <div className='flex flex-col items-center gap-2 px-4 py-10 text-center'>
              <span className='text-4xl' aria-hidden='true'>
                {emptyState.emoji}
              </span>
              <p className='max-w-full text-lg font-medium break-words'>
                {emptyState.title}
              </p>
              <p className='text-muted-foreground max-w-xs text-sm'>
                {emptyState.body}
              </p>
              {canReset && (
                <Button
                  type='button'
                  variant='outline'
                  rounded='full'
                  className='mt-2'
                  onClick={resetAll}
                >
                  <RotateCcw className='h-4 w-4' /> Reset search, filters and
                  sort
                </Button>
              )}
            </div>
          ) : (
            sections.map(({ label, rows: sectionRows }) => (
              <div key={label ?? 'all'} className='space-y-3'>
                {label && <SectionDivider label={label} />}
                {renderRows(sectionRows)}
              </div>
            ))
          )}
        </>
      )}
    </section>
  );
}

export default WatchlistScreen;
