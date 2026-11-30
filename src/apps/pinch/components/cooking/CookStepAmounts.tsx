import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import {
  CookAmountButton,
  CookConversionLine,
} from '@apps/pinch/components/cooking/CookAmount';
import type { CookRow } from '@apps/pinch/components/cooking/CookIngredientsView';
import { getAmountsCaption } from '@apps/pinch/utils/cooks';
import { orderDryFirst } from '@apps/pinch/utils/measuringTools';

/** A step's lines as flat rows, name on the left and amount on the right; with `onToggleAdded` each has a tick for what the person has put in, and the name beside it is its target. */
export function CookAmountRows({
  rows,
  className,
  added,
  onToggleAdded,
}: {
  rows: CookRow[];
  className?: string;
  added?: Record<string, boolean>;
  onToggleAdded?: (id: string, isAdded: boolean) => void;
}) {
  return (
    <ul className={join('divide-border divide-y', className)}>
      {rows.map((row) => (
        <li key={row.id}>
          <div className='flex items-baseline justify-between gap-3 py-1.5 text-sm sm:[@media(min-height:701px)]:py-2 sm:[@media(min-height:701px)]:text-base'>
            <label
              className={join(
                'flex min-w-0 items-baseline gap-2',
                onToggleAdded && 'cursor-pointer',
              )}
            >
              {onToggleAdded && (
                <span className='inline-flex shrink-0 self-center'>
                  <AppCheckbox
                    aria-label={`Added ${row.name}`}
                    isMark
                    checked={added?.[row.id] === true}
                    onCheckedChange={(checked) =>
                      onToggleAdded(row.id, checked === true)
                    }
                  />
                </span>
              )}
              <span className='min-w-0 wrap-break-word'>
                {row.name}
                {row.groupLabel && (
                  <>
                    {' '}
                    <span className='text-muted-foreground inline-block max-w-full text-xs sm:[@media(min-height:701px)]:text-sm'>
                      · {row.groupLabel}
                    </span>
                  </>
                )}
              </span>
            </label>
            <CookAmountButton
              row={row}
              className={
                row.isMeasured
                  ? 'shrink-0 font-semibold whitespace-nowrap'
                  : 'text-muted-foreground max-w-[50%] text-right wrap-break-word'
              }
            />
          </div>
          <CookConversionLine row={row} isCompact className='mb-1.5' />
        </li>
      ))}
    </ul>
  );
}

interface CookStepAmountsProps {
  /** The lines the step names, scaled. */
  rows: CookRow[];
  isAmountNoteShown: boolean;
  /** With these, each line has a tick for what the person has put in. */
  added?: Record<string, boolean>;
  onToggleAdded?: (id: string, isAdded: boolean) => void;
  /** With this the block folds to one line and back; `onStopShowing` adds Turn off to the folded line, which turns it off for good. */
  fold?: { isFolded: boolean; onSetFolded: (isFolded: boolean) => void };
  onStopShowing?: () => void;
  /** The setting is off: the block is not drawn, only this notice where it was just turned off. */
  off?: { isNoticeShown: boolean; onTurnOn: () => void };
  className?: string;
}

/** A step's own lines with their amounts, quieter than the instruction above them, and the note that amounts written in a scaled step stay as written. */
function CookStepAmounts({
  rows,
  isAmountNoteShown,
  added,
  onToggleAdded,
  fold,
  onStopShowing,
  off,
  className,
}: CookStepAmountsProps) {
  const { rows: ordered, hint } = orderDryFirst(rows);
  const amountNote = isAmountNoteShown ? (
    <p className={join('text-muted-foreground text-xs', className)}>
      Amounts written in this step stay as they are.
    </p>
  ) : null;
  if (off) {
    return (
      <>
        {off.isNoticeShown && (
          <div
            className={join(
              'text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-2 text-xs',
              className,
            )}
          >
            <p>
              Ingredients under each step are off. They’re still behind
              Ingredients, and Settings can turn them back on.
            </p>
            <Button
              type='button'
              variant='secondary'
              className="relative h-8! min-h-0! rounded-full! px-3! text-xs before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']"
              onClick={off.onTurnOn}
            >
              Turn back on
            </Button>
          </div>
        )}
        {amountNote}
      </>
    );
  }
  if (rows.length === 0) return amountNote;

  const caption = getAmountsCaption(rows.length);
  if (fold?.isFolded) {
    const isAllIn =
      added !== undefined && rows.every((row) => added[row.id] === true);
    return (
      <section
        aria-label='For this step'
        className={join(
          'bg-muted/50 border-border flex items-center overflow-hidden rounded-2xl border',
          className,
        )}
      >
        <Button
          type='button'
          variant='tertiary'
          aria-expanded={false}
          aria-label={`Show this step's ingredients (${rows.length} ${rows.length === 1 ? 'item' : 'items'})`}
          className='text-muted-foreground! h-10 min-h-0! min-w-0 flex-1 justify-between! gap-2 px-4! text-xs font-medium sm:[@media(min-height:701px)]:text-sm'
          onClick={() => fold.onSetFolded(false)}
        >
          <span className='mr-auto flex min-w-0 items-center gap-1 truncate'>
            <span className='truncate'>{caption}</span>
            {isAllIn && (
              <>
                <span aria-hidden='true'>·</span>
                <span className='shrink-0'>all in</span>
                <Check
                  className='h-3.5 w-3.5 shrink-0 text-[var(--pinch-drizzle)]'
                  aria-hidden='true'
                />
              </>
            )}
          </span>
          <ChevronDown className='h-4 w-4 shrink-0' aria-hidden='true' />
        </Button>
        {onStopShowing && (
          <Button
            type='button'
            variant='tertiary'
            aria-label='Stop showing ingredients under each step'
            className='text-muted-foreground! border-border h-10 min-h-0! shrink-0 rounded-none! border-l px-3! text-xs font-normal'
            onClick={onStopShowing}
          >
            Turn off
          </Button>
        )}
      </section>
    );
  }

  return (
    <section
      aria-label='For this step'
      className={join(
        'bg-muted/50 border-border rounded-2xl border px-4 py-3',
        className,
      )}
    >
      <div className='flex items-center justify-between gap-2'>
        <p className='text-muted-foreground text-xs font-medium sm:[@media(min-height:701px)]:text-sm'>
          {caption}
        </p>
        {fold && (
          <Button
            type='button'
            variant='tertiary'
            aria-expanded={true}
            aria-label="Fold this step's ingredients"
            className="text-muted-foreground relative z-10 -my-1.5 -mr-1.5 h-7! min-h-0! w-7! shrink-0 p-0! before:absolute before:-inset-1.5 before:content-['']"
            onClick={() => fold.onSetFolded(true)}
          >
            <ChevronUp className='h-4 w-4' aria-hidden='true' />
          </Button>
        )}
      </div>
      <CookAmountRows
        rows={ordered}
        added={added}
        onToggleAdded={onToggleAdded}
        className='mt-1'
      />
      {hint !== null && (
        <p className='text-muted-foreground pt-1 text-xs'>{hint}</p>
      )}
      {isAmountNoteShown && (
        <p className='text-muted-foreground border-border mt-1 border-t pt-2 text-xs'>
          Amounts written in this step stay as they are.
        </p>
      )}
    </section>
  );
}

export default CookStepAmounts;
