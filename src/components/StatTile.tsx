import type { ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronRight } from 'lucide-react';

interface StatTileProps {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
  detail?: ReactNode;
  /** Icon above the number instead of beside it, for tiles that sit three across. */
  isStacked?: boolean;
  /** A help icon for a number that needs explaining: beside the label from `sm` up, in the tile's top-right corner on a phone, where a label that wraps would strand it. */
  help?: ReactNode;
  /** Makes the tile itself a button (and only the tile: its neighbours and the gaps between are not part of it); the help icon keeps its own tap. */
  onOpen?: { label: string; onClick: () => void };
  /** A chevron in the tile's corner that says it opens something; only with `onOpen`. */
  hasChevron?: boolean;
  /** A target to show progress toward; a met one tints the whole tile. */
  goal?: { current: number; target: number };
  /** Dims the tile and invites setting something up (a goal) with a button, instead of showing progress. */
  prompt?: {
    label: string;
    shortLabel: string;
    ariaLabel: string;
    onClick: () => void;
  };
  className?: string;
}

/** One number and a label: the only card allowed inside an A-List screen. */
function StatTile({
  label,
  value,
  icon,
  detail,
  help,
  isStacked = false,
  onOpen,
  hasChevron = false,
  goal,
  prompt,
  className,
}: StatTileProps) {
  const isGoalMet = goal !== undefined && goal.current >= goal.target;
  const progress = goal
    ? Math.min(100, Math.round((goal.current / goal.target) * 100))
    : 0;

  return (
    <div
      className={join(
        'border-border bg-card relative flex gap-3 rounded-2xl border px-3 py-3',
        isStacked
          ? 'flex-col items-center text-center max-sm:px-1.5'
          : 'flex-wrap items-center',
        Boolean(icon) && !isStacked && 'content-center max-sm:gap-2',
        isGoalMet && 'border-success/40 bg-success/10',
        prompt && 'border-dashed bg-transparent',
        onOpen && 'hover:bg-muted/50 active:bg-muted/50',
        className,
      )}
    >
      {onOpen && (
        <Button
          type='button'
          variant='tertiary'
          aria-label={onOpen.label}
          onClick={onOpen.onClick}
          className='absolute inset-0 h-full w-full rounded-2xl!'
        />
      )}
      {onOpen && hasChevron && (
        <ChevronRight
          className='text-muted-foreground pointer-events-none absolute top-3 right-2.5 size-4'
          aria-hidden='true'
        />
      )}
      {icon && (
        <span
          className={join(
            'bg-secondary text-secondary-foreground pointer-events-none relative grid size-10 shrink-0 place-items-center rounded-full text-xl',
            !isStacked && 'max-sm:size-9 max-sm:text-lg',
          )}
          aria-hidden='true'
        >
          {icon}
        </span>
      )}
      <div
        className={join(
          'min-w-0',
          // Sized by its longest word, so words too wide to sit beside the icon drop under it together.
          isStacked ? 'w-full' : 'grow basis-[min-content]',
          onOpen &&
            'pointer-events-none relative [&_button]:pointer-events-auto',
          onOpen && hasChevron && 'pr-5',
        )}
      >
        <p
          className={join(
            'leading-tight font-semibold tabular-nums',
            isStacked ? 'text-xl' : 'text-lg sm:text-xl',
            Boolean(help) &&
              !isStacked &&
              (icon ? 'pr-4 sm:pr-0' : 'pr-6 sm:pr-0'),
            prompt && 'text-muted-foreground',
          )}
        >
          {value}
        </p>
        <div
          className={join(
            'text-muted-foreground flex items-center gap-0.5 text-xs',
            isStacked && 'justify-center',
          )}
        >
          <span className='min-w-0 leading-tight wrap-break-word'>{label}</span>
          {help && (
            <span className='absolute top-2 right-1.5 z-10 sm:relative sm:inset-auto'>
              {help}
            </span>
          )}
        </div>
        {prompt && (
          <Button
            type='button'
            size='sm'
            rounded='full'
            variant='secondary'
            className="relative mx-auto mt-2 h-7 min-h-0 w-fit px-3 py-0 text-xs after:absolute after:-inset-x-2 after:-inset-y-1.5 after:content-['']"
            aria-label={prompt.ariaLabel}
            onClick={prompt.onClick}
          >
            <span className='sm:hidden'>{prompt.shortLabel}</span>
            <span className='max-sm:hidden'>{prompt.label}</span>
          </Button>
        )}
        {goal && (
          <div
            className='bg-muted mt-2 h-1.5 w-full overflow-hidden rounded-full'
            role='progressbar'
            aria-valuenow={goal.current}
            aria-valuemax={goal.target}
            aria-label={`${label} goal`}
          >
            <div
              className={join(
                'h-full rounded-full',
                isGoalMet ? 'bg-success' : 'bg-primary',
              )}
              style={{ width: `${progress}%` }}
            />
          </div>
        )}
        {(isGoalMet || detail) && (
          <p
            className={join(
              'text-xs',
              isGoalMet
                ? 'text-success mt-1 font-medium'
                : 'text-muted-foreground',
            )}
          >
            {isGoalMet ? (
              <>
                <span aria-hidden='true'>🏆</span>{' '}
                <span className='max-sm:sr-only'>Goal </span>
                <span className='sm:lowercase'>Met</span>
              </>
            ) : (
              detail
            )}
          </p>
        )}
      </div>
    </div>
  );
}

export default StatTile;
