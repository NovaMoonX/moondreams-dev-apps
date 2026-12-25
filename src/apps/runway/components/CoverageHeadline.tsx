import type { ReactNode } from 'react';
import { ChevronRight, CircleCheck, TriangleAlert } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import SensitiveValue from '@/components/SensitiveValue';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatCents } from '@/utils/moneyUtils';
import {
  CONFIRM_FLOW_WORDS,
  DRAFT_WORDS,
  HOME_WORDS,
} from '@apps/runway/constants';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import type { BillShort } from '@apps/runway/utils/homeCards';
import {
  describeCoverage,
  isAnythingLate,
} from '@apps/runway/utils/lookaheadText';

interface CoverageHeadlineProps {
  freeCents: number;
}

/** What the day's money leaves once every item has had its turn (less than nothing when the person covered the difference from Free to Spend): its own framed block under the day's lines, in the card's neutral colour so the figure above it stays the one emphasized surface. */
function CoverageHeadline({ freeCents }: CoverageHeadlineProps) {
  const { isHidden } = useValuesHidden();
  // Hidden, the block is the same whatever the figure, so it can't tell over from under.
  if (!isHidden && freeCents === 0) return null;
  return (
    <div className='border-border bg-card flex min-h-12 items-center justify-between gap-3 rounded-2xl border px-3 py-2'>
      <span className='min-w-0'>
        <span className='block font-medium'>{DRAFT_WORDS.dayLeft}</span>
        {freeCents < 0 && !isHidden && (
          <span className='text-muted-foreground block text-sm'>
            {CONFIRM_FLOW_WORDS.coveredDay}
          </span>
        )}
      </span>
      <span className='text-lg font-semibold whitespace-nowrap tabular-nums'>
        <SensitiveValue>{formatCents(freeCents)}</SensitiveValue>
      </span>
    </div>
  );
}

interface HoldsThroughLineProps {
  lookahead: Lookahead;
  today: number;
  /** A help icon at the end of the line, for what the figure leaves out. */
  help?: ReactNode;
  billShorts: readonly BillShort[];
  /** What is due now and short, shown as a door in place of the coverage line. */
  due?: { isShort: boolean; text: string; onOpen: () => void } | null;
}

/** Whether the plan covers every bill and for how long, in one line. A gap is said as a gap in the plan, never as missing money. */
export function HoldsThroughLine({
  lookahead,
  today,
  help,
  billShorts,
  due = null,
}: HoldsThroughLineProps) {
  if (due) {
    return (
      <Button
        type='button'
        variant='tertiary'
        className='text-foreground! h-auto min-h-10 w-full justify-start gap-1.5 px-0! py-1 text-left font-medium whitespace-normal'
        onClick={due.onOpen}
      >
        {due.isShort && (
          <TriangleAlert
            className='text-warning h-4 w-4 shrink-0'
            aria-hidden='true'
          />
        )}
        <span className='text-sm'>{due.text}</span>
        <ChevronRight
          className='text-muted-foreground h-4 w-4 shrink-0'
          aria-hidden='true'
        />
      </Button>
    );
  }
  if (!lookahead.hasBills) {
    return (
      <p className='text-muted-foreground text-sm'>{HOME_WORDS.noBills}</p>
    );
  }
  const { isClear, text } = describeCoverage(lookahead, today, billShorts);
  if (isClear && isAnythingLate(lookahead)) return null;
  const lastSpace = text.lastIndexOf(' ');
  return (
    <div className='flex min-h-10 items-center gap-1'>
      {isClear && (
        <CircleCheck
          className='text-primary h-4 w-4 shrink-0'
          aria-hidden='true'
        />
      )}
      <p className='text-sm font-medium text-balance'>
        {text.slice(0, lastSpace + 1)}
        <span className='whitespace-nowrap'>
          {text.slice(lastSpace + 1)}
          {help && (
            <span className='ml-1 inline-flex align-middle'>{help}</span>
          )}
        </span>
      </p>
    </div>
  );
}

export default CoverageHeadline;
