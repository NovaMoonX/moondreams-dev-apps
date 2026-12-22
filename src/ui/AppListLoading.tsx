import { useState, type ReactNode } from 'react';

import { Skeleton } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import { CARD_CLASS, SURFACE_CLASS } from '@ui/siteSurface';

const STEP_MS = 90;
const NAME_WIDTHS = ['w-10', 'w-12', 'w-9', 'w-11', 'w-8'];
const ROW_WIDTHS = ['w-20', 'w-28', 'w-24', 'w-32', 'w-16'];

/** Each piece breathes a beat after the one before it, so the light passes over the list instead of the whole list blinking. */
function Piece({ step, className }: { step: number; className?: string }) {
  return (
    <Skeleton
      className={join('motion-reduce:animate-none', className)}
      style={{ animationDelay: `${step * STEP_MS}ms` }}
    />
  );
}

const range = (count: number) => Array.from({ length: count }, (_, at) => at);

/** The tiles of Home's phone grid, before the apps are known. */
export function AppTilesLoading({ count }: { count: number }) {
  return (
    <div
      className={join(
        CARD_CLASS,
        'grid grid-cols-3 gap-x-2 gap-y-4 px-3 py-5 min-[360px]:grid-cols-4',
      )}
    >
      {range(count).map((at) => (
        <div key={at} className='flex flex-col items-center gap-1.5 p-1'>
          <Piece step={at} className='size-14 rounded-2xl!' />
          <span className='flex h-[30px]'>
            <Piece
              step={at}
              className={join(
                'mt-[2.5px] h-2.5 rounded-full!',
                NAME_WIDTHS[at % NAME_WIDTHS.length],
              )}
            />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Home's cards with descriptions, before the apps are known. */
export function AppCardsLoading({ count }: { count: number }) {
  return (
    <div className='grid gap-4 sm:grid-cols-2'>
      {range(count).map((at) => (
        <div
          key={at}
          className={join(
            SURFACE_CLASS,
            'border-border/60 flex flex-col gap-4 rounded-2xl border p-5 shadow-sm',
          )}
        >
          <div className='flex items-center gap-4'>
            <Piece step={at} className='size-16 rounded-2xl!' />
            <Piece
              step={at}
              className={join(
                'h-5 rounded-full!',
                ROW_WIDTHS[at % ROW_WIDTHS.length],
              )}
            />
          </div>
          <div className='flex h-15 flex-col justify-around'>
            <Piece step={at + 1} className='h-3 w-full rounded-full!' />
            <Piece step={at + 1} className='h-3 w-11/12 rounded-full!' />
            <Piece step={at + 1} className='h-3 w-3/5 rounded-full!' />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The one card Home shows someone with no apps, before that is known for sure; the unseen `note` gives it its height. */
export function AppNoteLoading({ note }: { note: string }) {
  return (
    <div className={join(CARD_CLASS, 'relative text-center text-sm')}>
      <span aria-hidden='true' className='invisible'>
        {note}
      </span>
      <div className='absolute inset-0 grid place-items-center'>
        <Piece step={0} className='h-3 w-3/5 rounded-full!' />
      </div>
    </div>
  );
}

/** The side menu's rows, before the apps are known. */
export function AppRowsLoading({ count }: { count: number }) {
  return (
    <div className='divide-border/60 divide-y'>
      {range(count).map((at) => (
        <div key={at}>
          <div className='flex h-14 items-center gap-3 px-2'>
            <Piece step={at} className='size-10 shrink-0 rounded-xl!' />
            <Piece
              step={at}
              className={join(
                'h-3.5 rounded-full!',
                ROW_WIDTHS[at % ROW_WIDTHS.length],
              )}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

interface AppListRevealProps {
  isLoading: boolean;
  /** Drawn while loading, after a beat, so a list that is ready at once never flashes it. */
  loading: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Shows the loading pieces, then fades the real list in over the same space; a list already loaded when it mounts simply shows. */
export function AppListReveal({
  isLoading,
  loading,
  children,
  className,
}: AppListRevealProps) {
  const [canFade, setCanFade] = useState(isLoading);

  if (isLoading) {
    return (
      <div
        key='loading'
        role='status'
        aria-label='Loading your apps'
        className={join('app-list-loading', className)}
        onAnimationStart={(event) => {
          if (event.animationName === 'app-list-in') setCanFade(true);
        }}
      >
        {loading}
      </div>
    );
  }

  return (
    // Its own element, or the browser takes the fade for the one already played.
    <div
      key='shown'
      className={join(canFade && 'app-list-shown', className)}
      onAnimationEnd={(event) => {
        if (event.animationName === 'app-list-settle') setCanFade(false);
      }}
    >
      {children}
    </div>
  );
}
