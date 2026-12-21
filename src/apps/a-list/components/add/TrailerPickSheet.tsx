import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useQuery } from '@tanstack/react-query';
import { LoaderCircle, Trash2 } from 'lucide-react';
import { Fragment, useState } from 'react';

import Drawer from '@/components/Drawer';
import Pill from '@/components/Pill';
import ShowMoreButton from '@/components/ShowMoreButton';
import { useSheetHistory } from '@/hooks/useBackHistory';
import { formatDuration } from '@/utils/formatUtils';
import PosterCover from '@apps/a-list/components/shared/PosterCover';
import {
  WATCH_PRIORITIES,
  WATCH_PRIORITY_EMOJIS,
  WATCH_PRIORITY_LABELS,
} from '@apps/a-list/constants';
import { movieDetailsQueryOptions } from '@apps/a-list/queries/movieQueries';
import type { WatchPriority } from '@apps/a-list/types';
import { getReleaseLabel } from '@apps/a-list/utils/releaseLabel';

const SYNOPSIS_FOLD_CHARS = 200;

export interface TrailerPickMovie {
  movieKey: string;
  title: string;
  posterUrl: string | null;
  year: number | null;
  /** Date-only; known from the suggestions list before the lookup answers, else null. */
  releaseDate: number | null;
  overview: string | null;
  genres: string[];
}

interface TrailerPickSheetProps {
  movie: TrailerPickMovie;
  /** Null until the movie is on the watchlist: a priority tap is what saves it. */
  priority: WatchPriority | null;
  isSaving: boolean;
  isRemoving: boolean;
  todayDay: number;
  onChoose: (priority: WatchPriority) => void;
  onRemove: () => void;
  onClose: () => void;
}

/** A trailer pick's details, so a title that sounds like another can be told apart before it is saved. */
function TrailerPickSheet({
  movie,
  priority,
  isSaving,
  isRemoving,
  todayDay,
  onChoose,
  onRemove,
  onClose,
}: TrailerPickSheetProps) {
  const { dialogId, onDialogClose } = useSheetHistory(true, onClose);
  const isLookupEnabled = /^(imdb|tmdb)-/.test(movie.movieKey);
  const details = useQuery({
    ...movieDetailsQueryOptions(movie.movieKey),
    enabled: isLookupEnabled,
  });
  const [isSynopsisOpen, setIsSynopsisOpen] = useState(false);
  const isSaved = priority !== null;

  const releaseFact = details.data
    ? getReleaseLabel(details.data.releaseDate, todayDay)
    : movie.year === null
      ? null
      : String(movie.year);
  const lengthFacts = details.data
    ? [
        details.data.runtimeMinutes === null
          ? null
          : formatDuration(details.data.runtimeMinutes * 60_000),
        details.data.contentRating,
      ].filter((fact): fact is string => Boolean(fact))
    : [];

  return (
    <Drawer
      id={dialogId}
      isOpen
      onClose={onDialogClose}
      title={movie.title}
    >
      <div className='space-y-5'>
        <div className='flex gap-3'>
          <span className='h-30 w-20 shrink-0 overflow-hidden rounded-xl shadow-sm'>
            <PosterCover title={movie.title} posterUrl={movie.posterUrl} />
          </span>
          <div className='min-w-0 space-y-1'>
            <p className='text-muted-foreground min-h-5 text-sm'>
              {releaseFact}
            </p>
            {isLookupEnabled && (
              <p className='text-muted-foreground flex min-h-5 items-center gap-1.5 text-sm'>
                {details.isPending && (
                  <>
                    <LoaderCircle
                      className='size-3.5 shrink-0 motion-safe:animate-spin'
                      aria-hidden
                    />
                    Getting details…
                  </>
                )}
                {details.isError && 'Couldn’t get the length and rating.'}
                {lengthFacts.length > 0 && (
                  <span>
                    {lengthFacts.map((fact, index) => (
                      <Fragment key={fact}>
                        {index > 0 && ' · '}
                        <span className='whitespace-nowrap'>{fact}</span>
                      </Fragment>
                    ))}
                  </span>
                )}
              </p>
            )}
            {movie.genres.length > 0 && (
              <p className='text-muted-foreground text-sm'>
                {movie.genres.join(' · ')}
              </p>
            )}
            {isSaved && (
              <p className='text-muted-foreground flex items-center gap-1.5 text-sm'>
                {isSaving && (
                  <LoaderCircle
                    className='size-3.5 shrink-0 motion-safe:animate-spin'
                    aria-hidden='true'
                  />
                )}
                {isSaving ? 'Saving…' : 'On your watchlist'}
              </p>
            )}
          </div>
        </div>
        {movie.overview && (
          <div>
            <p
              className={
                isSynopsisOpen || movie.overview.length <= SYNOPSIS_FOLD_CHARS
                  ? 'text-sm'
                  : 'line-clamp-4 text-sm'
              }
            >
              {movie.overview}
            </p>
            {movie.overview.length > SYNOPSIS_FOLD_CHARS && (
              <ShowMoreButton
                isOpen={isSynopsisOpen}
                onClick={() => setIsSynopsisOpen((current) => !current)}
              >
                {isSynopsisOpen ? 'Show less' : 'Read more'}
              </ShowMoreButton>
            )}
          </div>
        )}
        <div className='space-y-2'>
          <p className='font-medium'>How badly do you want to see it?</p>
          {!isSaved && (
            <p className='text-muted-foreground text-sm'>
              Tap one to add it to your watchlist.
            </p>
          )}
          <div className='flex flex-wrap gap-x-2 gap-y-3'>
            {WATCH_PRIORITIES.map((option) => (
              <Pill
                key={option}
                emoji={WATCH_PRIORITY_EMOJIS[option]}
                isSelected={priority === option}
                className="relative before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
                onClick={() => onChoose(option)}
              >
                {WATCH_PRIORITY_LABELS[option]}
              </Pill>
            ))}
          </div>
        </div>
        {isSaved && (
          <Button
            type='button'
            variant='tertiary'
            size='sm'
            rounded='full'
            className="text-muted-foreground! relative -ml-2 gap-1.5 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
            loading={isRemoving}
            disabled={isSaving || isRemoving}
            onClick={onRemove}
          >
            <Trash2 className='size-4' aria-hidden='true' />
            Take it off my watchlist
          </Button>
        )}
      </div>
    </Drawer>
  );
}

export default TrailerPickSheet;
