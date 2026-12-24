import { CalendarArrowUp, ChevronRight, TriangleAlert } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatCents } from '@/utils/moneyUtils';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import { BILL_FILL_WORDS } from '@apps/runway/constants';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import type { BillFill } from '@apps/runway/utils/billFill';
import { describeBillFillDoor } from '@apps/runway/utils/billText';

interface BillFillRowProps {
  fill: BillFill;
  once: string | null;
  onOpen: () => void;
}

/** A bill's next payment as a door to how it fills up: whether it is met by its due date, one line on the pays that fill it, a thin bar of what is in against what is planned, and what is set aside of the whole under it. While amounts are hidden it draws no bar, and a shortfall is the neutral "needs a look" row. */
function BillFillRow({ fill, once, onOpen }: BillFillRowProps) {
  const mask = useMaskedText();
  const { isHidden } = useValuesHidden();
  const { summary, steps } = fill;
  const words = describeBillFillDoor(summary, isHidden, once);
  if (isHidden && words.isShort) return <NeedsALookRow />;

  const plannedCents = steps
    .filter((step) => !step.isIn)
    .reduce((sum, step) => sum + step.cents, 0);
  const inPercent = Math.min(
    100,
    Math.max(0, (summary.setAsideCents / summary.totalCents) * 100),
  );
  const plannedPercent = Math.min(
    100 - inPercent,
    Math.max(0, (plannedCents / summary.totalCents) * 100),
  );

  return (
    <div className='border-border overflow-hidden rounded-2xl border'>
      <Button
        type='button'
        variant='tertiary'
        className='text-foreground! h-auto min-h-11 w-full items-center justify-start gap-3 rounded-none px-3! py-2 text-left font-normal whitespace-normal'
        aria-label={[
          isHidden ? null : BILL_FILL_WORDS.rowLabel,
          mask(words.title),
          words.sub === null ? null : mask(words.sub),
          isHidden
            ? null
            : mask(
                `${summary.shortCents > 0 && summary.coveredCents > 0 ? `${BILL_FILL_WORDS.fromFree(formatCents(summary.coveredCents))}. ` : ''}${BILL_FILL_WORDS.setAsideNow(formatCents(Math.max(0, summary.setAsideCents)))} ${BILL_FILL_WORDS.ofTotal(formatCents(summary.totalCents))}`,
              ),
        ]
          .filter((part) => part !== null)
          .join('. ')}
        onClick={onOpen}
      >
        {words.isShort ? (
          <TriangleAlert
            className='text-warning h-4 w-4 shrink-0'
            aria-hidden='true'
          />
        ) : (
          <CalendarArrowUp
            className='text-muted-foreground h-4 w-4 shrink-0'
            aria-hidden='true'
          />
        )}
        <span className='min-w-0 flex-1'>
          <span className='block text-[15px] leading-5 font-medium break-words'>
            {mask(words.title)}
          </span>
          {words.sub !== null && (
            <span className='text-muted-foreground block text-[13px]'>
              {mask(words.sub)}
            </span>
          )}
          {!isHidden && (
            <span
              className='bg-muted mt-2 flex h-1.5 w-full overflow-hidden rounded-full'
              aria-hidden='true'
            >
              <span
                className='runway-fill-in h-full'
                style={{ width: `${inPercent}%` }}
              />
              <span
                className='runway-fill-planned h-full'
                style={{ width: `${plannedPercent}%` }}
              />
            </span>
          )}
          {!isHidden && summary.shortCents > 0 && summary.coveredCents > 0 && (
            <span className='text-muted-foreground mt-1 block text-[13px]'>
              {mask(
                BILL_FILL_WORDS.fromFree(formatCents(summary.coveredCents)),
              )}
            </span>
          )}
          {!isHidden && (
            <span className='text-muted-foreground mt-1 flex flex-wrap justify-between gap-x-3 text-[13px] tabular-nums'>
              <span className='whitespace-nowrap'>
                {mask(
                  BILL_FILL_WORDS.setAsideNow(
                    formatCents(Math.max(0, summary.setAsideCents)),
                  ),
                )}
              </span>
              <span className='ml-auto whitespace-nowrap'>
                {mask(BILL_FILL_WORDS.ofTotal(formatCents(summary.totalCents)))}
              </span>
            </span>
          )}
        </span>
        <ChevronRight
          className='text-muted-foreground h-4 w-4 shrink-0'
          aria-hidden='true'
        />
      </Button>
    </div>
  );
}

export default BillFillRow;
