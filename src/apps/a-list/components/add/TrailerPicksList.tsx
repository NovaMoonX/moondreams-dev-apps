import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useState } from 'react';
import { ChevronRight, LoaderCircle } from 'lucide-react';

import ShowMoreButton from '@/components/ShowMoreButton';
import PosterCover from '@apps/a-list/components/shared/PosterCover';
import {
  WATCH_PRIORITY_EMOJIS,
  WATCH_PRIORITY_LABELS,
} from '@apps/a-list/constants';
import type { WatchPriority } from '@apps/a-list/types';

const PICKS_SHOWN = 3;

export interface TrailerPick {
  movieKey: string;
  title: string;
  posterUrl: string | null;
  priority: WatchPriority;
  isSaving: boolean;
}

interface TrailerPicksListProps {
  /** Newest first. */
  picks: TrailerPick[];
  onOpen: (movieKey: string) => void;
}

function StatusLine({ pick }: { pick: TrailerPick }) {
  if (pick.isSaving)
    return (
      <span className='text-muted-foreground flex items-center gap-1.5 text-xs'>
        <LoaderCircle
          className='size-3.5 shrink-0 motion-safe:animate-spin'
          aria-hidden='true'
        />
        Saving…
      </span>
    );
  return (
    <span className='text-muted-foreground block text-xs'>
      {WATCH_PRIORITY_EMOJIS[pick.priority]}{' '}
      {WATCH_PRIORITY_LABELS[pick.priority]}
    </span>
  );
}

/** What has been saved from trailers so far, each opening its details to change or take it off. */
function TrailerPicksList({ picks, onOpen }: TrailerPicksListProps) {
  // A short phone keeps the search on the first screen: only the latest picks show until asked.
  const [isAllShown, setIsAllShown] = useState(false);
  const shown = isAllShown ? picks : picks.slice(0, PICKS_SHOWN);

  return (
    <section className='space-y-2'>
      <h3 className='text-muted-foreground flex items-center gap-2 text-xs font-semibold tracking-wide uppercase'>
        <span className='w-5 shrink-0 text-center text-sm' aria-hidden='true'>
          📽️
        </span>
        Added from trailers · {picks.length}
      </h3>
      {picks.length > 0 && (
        <ul className='space-y-0.5'>
          {shown.map((pick) => (
            <li key={pick.movieKey}>
              <Button
                type='button'
                variant='tertiary'
                size='stripped'
                onClick={() => onOpen(pick.movieKey)}
                aria-label={`${pick.title}: see details or change how badly you want to see it`}
                className='text-foreground! hover:bg-muted h-auto w-full justify-start gap-3 rounded-2xl px-2 py-1.5 text-left'
              >
                <span className='h-10 w-7 shrink-0 overflow-hidden rounded-md shadow-sm'>
                  <PosterCover
                    title={pick.title}
                    posterUrl={pick.posterUrl}
                    compact
                  />
                </span>
                <span className='min-w-0 flex-1'>
                  <span className='block truncate text-sm font-medium'>
                    {pick.title}
                  </span>
                  <StatusLine pick={pick} />
                </span>
                <ChevronRight
                  className='text-muted-foreground size-4 shrink-0'
                  aria-hidden='true'
                />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {picks.length > PICKS_SHOWN && (
        <ShowMoreButton
          isOpen={isAllShown}
          onClick={() => setIsAllShown((current) => !current)}
        >
          {isAllShown ? 'Show fewer' : `Show all ${picks.length}`}
        </ShowMoreButton>
      )}
    </section>
  );
}

export default TrailerPicksList;
