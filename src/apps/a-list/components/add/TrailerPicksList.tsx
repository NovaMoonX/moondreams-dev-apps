import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useState } from 'react';
import { ChevronRight, LoaderCircle, Trash2 } from 'lucide-react';

import Pill from '@/components/Pill';
import ShowMoreButton from '@/components/ShowMoreButton';
import PosterCover from '@apps/a-list/components/shared/PosterCover';
import {
  WATCH_PRIORITIES,
  WATCH_PRIORITY_EMOJIS,
  WATCH_PRIORITY_LABELS,
} from '@apps/a-list/constants';
import type { WatchPriority } from '@apps/a-list/types';

const EARLIER_PICKS_SHOWN = 2;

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
  /** Null when no pick is open, as after a removal. */
  focusedKey: string | null;
  onFocus: (movieKey: string) => void;
  onPriorityChange: (movieKey: string, priority: WatchPriority) => void;
  onRemove: (movieKey: string) => void;
  removingKey: string | null;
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

/** What has been saved from trailers so far: the pick in focus open for its priority, the rest one tap away. */
function TrailerPicksList({
  picks,
  focusedKey,
  onFocus,
  onPriorityChange,
  onRemove,
  removingKey,
}: TrailerPicksListProps) {
  const focused = picks.find((pick) => pick.movieKey === focusedKey);
  const others = picks.filter((pick) => pick.movieKey !== focusedKey);
  // A short phone keeps the search on the first screen: only the latest earlier picks show until asked.
  const [isAllShown, setIsAllShown] = useState(false);
  const othersShown = isAllShown
    ? others
    : others.slice(0, EARLIER_PICKS_SHOWN);

  return (
    <section className='space-y-2'>
      <h3 className='text-muted-foreground flex items-center gap-2 text-xs font-semibold tracking-wide uppercase'>
        <span className='w-5 shrink-0 text-center text-sm' aria-hidden='true'>
          📽️
        </span>
        Added from trailers · {picks.length}
      </h3>
      {focused && (
        <div className='bg-muted/50 space-y-3 rounded-2xl p-3'>
          <div className='flex items-center gap-3' aria-live='polite'>
            <span className='h-14 w-10 shrink-0 overflow-hidden rounded-lg shadow-sm'>
              <PosterCover
                title={focused.title}
                posterUrl={focused.posterUrl}
                compact
              />
            </span>
            <span className='min-w-0 flex-1'>
              <span className='block truncate font-medium'>
                {focused.title}
              </span>
              {focused.isSaving ? (
                <StatusLine pick={focused} />
              ) : (
                <span className='text-muted-foreground block text-xs'>
                  On your watchlist
                </span>
              )}
            </span>
          </div>
          <div className='space-y-2'>
            <p className='text-sm font-medium'>
              How badly do you want to see it?
            </p>
            <div className='flex flex-wrap gap-x-2 gap-y-3'>
              {WATCH_PRIORITIES.map((priority) => (
                <Pill
                  key={priority}
                  emoji={WATCH_PRIORITY_EMOJIS[priority]}
                  isSelected={focused.priority === priority}
                  className="relative before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
                  onClick={() => onPriorityChange(focused.movieKey, priority)}
                >
                  {WATCH_PRIORITY_LABELS[priority]}
                </Pill>
              ))}
            </div>
          </div>
          <Button
            type='button'
            variant='tertiary'
            size='sm'
            rounded='full'
            className="text-muted-foreground! relative -ml-2 gap-1.5 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
            loading={removingKey === focused.movieKey}
            disabled={focused.isSaving || removingKey !== null}
            onClick={() => onRemove(focused.movieKey)}
          >
            <Trash2 className='size-4' aria-hidden='true' />
            Take it off my watchlist
          </Button>
        </div>
      )}
      {others.length > 0 && (
        <ul className='space-y-0.5'>
          {othersShown.map((pick) => (
            <li key={pick.movieKey}>
              <Button
                type='button'
                variant='tertiary'
                size='stripped'
                onClick={() => onFocus(pick.movieKey)}
                aria-label={`${pick.title}: change how badly you want to see it`}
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
      {others.length > EARLIER_PICKS_SHOWN && (
        <ShowMoreButton
          isOpen={isAllShown}
          onClick={() => setIsAllShown((current) => !current)}
        >
          {isAllShown ? 'Show fewer' : `Show all ${others.length}`}
        </ShowMoreButton>
      )}
    </section>
  );
}

export default TrailerPicksList;
