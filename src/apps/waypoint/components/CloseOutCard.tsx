import { Button } from '@moondreamsdev/dreamer-ui/components';
import { Ticket } from 'lucide-react';

import { getDayLabel } from '@/utils/dateRangeUtils';
import type {
  PersonalExpense,
  TripExpense,
  TripSpace,
} from '@apps/waypoint/types';
import { formatCloseOutRange } from '@apps/waypoint/components/closeOutFormat';
import { readPersonalAmount } from '@apps/waypoint/utils/personalAmount';
import { getExpenseTotalAmount } from '@apps/waypoint/utils/splitCalculators';

const CARD_TITLES = 3;
const SETTLE_FROM = 4;

interface CloseOutCardProps {
  trip: TripSpace;
  currency: string;
  dayCount: number;
  memberIds: string[];
  /** The closed expenses the viewer is asked about, with the ones answered in the batches split out. */
  askedShared: TripExpense[];
  askedPersonal: PersonalExpense[];
  exact: TripExpense[];
  estimates: TripExpense[];
  /** Ids the person chose to leave closed, until something new closes. */
  leftIds: readonly string[];
  onEnterOne: () => void;
  onPutBackOne: () => void;
  onShowFolds: () => void;
  onSettle: () => void;
}

const getPlural = (count: number, one: string, many: string) =>
  count === 1 ? one : many;

/** The Expenses card asking what closed expenses cost: one expense is answered here, a few open the folds, four or more open Settle what closed. */
function CloseOutCard({
  trip,
  currency,
  dayCount,
  memberIds,
  askedShared,
  askedPersonal,
  exact,
  estimates,
  leftIds,
  onEnterOne,
  onPutBackOne,
  onShowFolds,
  onSettle,
}: CloseOutCardProps) {
  const askedCount = askedShared.length + askedPersonal.length;
  const left = new Set(leftIds);
  const isAllLeft = [...askedShared, ...askedPersonal].every((expense) =>
    left.has(expense.id),
  );
  if (askedCount === 0 || isAllLeft) {
    return null;
  }

  const answerableCount =
    exact.length + estimates.length + askedPersonal.length;
  const isSettling = answerableCount >= SETTLE_FROM;
  const count = isSettling ? answerableCount : askedCount;
  const titles = [...askedShared, ...askedPersonal].map(
    (expense) => expense.title,
  );
  const single = askedShared[0] ?? askedPersonal[0];
  const singleRange =
    askedShared.length === 1
      ? {
          min: askedShared[0].amount ?? askedShared[0].amountMin ?? 0,
          max:
            askedShared[0].amount ??
            askedShared[0].amountMax ??
            askedShared[0].amountMin ??
            0,
        }
      : readPersonalAmount(askedPersonal[0] ?? { amount: null });
  const exactSum = exact.reduce(
    (sum, expense) =>
      sum +
      (getExpenseTotalAmount(expense, memberIds) ??
        expense.amount ??
        expense.amountMin ??
        0),
    0,
  );
  const settleParts = [
    exact.length > 0
      ? `${formatCloseOutRange({ min: exactSum, max: exactSum }, currency)} expected`
      : null,
    estimates.length > 0
      ? `${estimates.length} ${getPlural(estimates.length, 'estimate', 'estimates')}`
      : null,
  ].filter((part): part is string => part !== null);
  const yoursPart =
    askedPersonal.length > 0
      ? `${settleParts.length > 0 ? 'plus ' : ''}${askedPersonal.length} of yours`
      : null;
  const settleMeta = `${[settleParts.join(' and '), yoursPart].filter((part) => part).join(', ')} · not counted now`;
  const foldsMeta =
    titles.length > CARD_TITLES
      ? `${titles.slice(0, CARD_TITLES).join(', ')} and ${titles.length - CARD_TITLES} more`
      : titles.join(', ');

  return (
    <div className='border-border bg-card space-y-4 rounded-2xl border p-5'>
      <div className='flex items-start gap-3'>
        <span
          className='bg-secondary flex h-10 w-10 shrink-0 items-center justify-center rounded-xl'
          aria-hidden='true'
        >
          <Ticket className='h-5 w-5' />
        </span>
        <div className='min-w-0'>
          <p className='font-semibold text-pretty'>
            {count === 1
              ? `What did ${single.title} cost?`
              : `What did ${count} expenses cost?`}
          </p>
          <p className='text-muted-foreground text-sm text-pretty'>
            {count === 1
              ? `Expected ${formatCloseOutRange(singleRange, currency)}${single.dayIndex === null ? '' : ` · ${getDayLabel(trip.startDate, single.dayIndex, dayCount)}`} · not counted now`
              : isSettling
                ? settleMeta
                : foldsMeta}
          </p>
        </div>
      </div>
      <div className='flex flex-wrap gap-2'>
        {count === 1 ? (
          <>
            <Button type='button' className='min-h-10' onClick={onEnterOne}>
              Enter what it really cost
            </Button>
            <Button
              type='button'
              variant='tertiary'
              className='min-h-10'
              onClick={onPutBackOne}
            >
              Put it back
            </Button>
          </>
        ) : (
          <Button
            type='button'
            className='min-h-10'
            onClick={isSettling ? onSettle : onShowFolds}
          >
            Go through them
          </Button>
        )}
      </div>
    </div>
  );
}

export default CloseOutCard;
