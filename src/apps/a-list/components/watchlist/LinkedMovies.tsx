import type { ReactNode } from 'react';

import BackLink from '@/components/BackLink';
import type { WatchlistRowData } from '@apps/a-list/utils/watchlistRows';

interface LinkedMoviesProps {
  rows: WatchlistRowData[];
  /** Movies the notification named that are no longer on the watchlist. */
  goneCount: number;
  renderRows: (rows: WatchlistRowData[]) => ReactNode;
  onShowAll: () => void;
}

const getGoneText = (goneCount: number, hasRows: boolean) => {
  if (!hasRows)
    return goneCount === 1
      ? 'That movie isn’t on your watchlist any more.'
      : 'Those movies aren’t on your watchlist any more.';
  return goneCount === 1
    ? '1 more isn’t on your watchlist any more.'
    : `${goneCount} more aren’t on your watchlist any more.`;
};

/** The Watchlist narrowed to the movies a notification was about, as they are now, however late it is opened. */
function LinkedMovies({
  rows,
  goneCount,
  renderRows,
  onShowAll,
}: LinkedMoviesProps) {
  return (
    <div className='space-y-3'>
      <BackLink label='Whole watchlist' onBack={onShowAll} />
      <h3 className='text-base'>From your notification</h3>
      {rows.length > 0 && renderRows(rows)}
      {goneCount > 0 && (
        <p className='text-muted-foreground text-sm'>
          {getGoneText(goneCount, rows.length > 0)}
        </p>
      )}
    </div>
  );
}

export default LinkedMovies;
