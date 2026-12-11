import { useState } from 'react';

import { Button, Label } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Lock } from 'lucide-react';

import DebugDetails from '@/components/DebugDetails';
import DetailSheet from '@/components/DetailSheet';
import MoneyInput from '@/components/MoneyInput';
import { getDayDateLabel } from '@/utils/dateRangeUtils';
import { canFocusFieldOnOpen } from '@/utils/focusUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import type { PersonalExpense, TripSpace } from '@apps/waypoint/types';
import {
  getExpenseCategoryKey,
  getExpenseCategoryKeyLabel,
} from '@apps/waypoint/utils/expenseCategories';
import { parseAmount } from '@apps/waypoint/utils/expensePrice';
import {
  formatPersonalRange,
  readPersonalAmount,
} from '@apps/waypoint/utils/personalAmount';

interface ExpenseDetailsProps {
  isOpen: boolean;
  trip: TripSpace;
  expense: PersonalExpense | null;
  /** Its day passed without a final amount; it can be paid with what it cost, or put back. */
  isClosed: boolean;
  /** An estimate, or a closed one, passes what it really cost. */
  onMarkPaid: (amount?: number) => Promise<void>;
  onMarkUnpaid: () => Promise<void>;
  onPutBack: () => Promise<void>;
  onModify: () => void;
  onDelete: () => Promise<void>;
  onClose: () => void;
}

/** What a private expense holds, with the ways to pay it, put it back, change it or delete it. Only its owner ever sees it. */
function ExpenseDetails({
  isOpen,
  trip,
  expense,
  isClosed,
  onMarkPaid,
  onMarkUnpaid,
  onPutBack,
  onModify,
  onDelete,
  onClose,
}: ExpenseDetailsProps) {
  const { confirm } = useActionModal();
  const [isAsking, setIsAsking] = useState(false);
  const [cameTo, setCameTo] = useState('');
  const [working, setWorking] = useState<string | null>(null);
  const [issue, setIssue] = useState<{
    message: string;
    detail: string;
  } | null>(null);

  if (expense === null) {
    return null;
  }

  const expected = formatPersonalRange(
    readPersonalAmount(expense),
    expense.currency,
  );
  const isPaid = expense.status === 'PAID';
  const isOpenClosed = isClosed && !isPaid;
  const needsAmount = !isPaid && (expense.amount === null || isClosed);
  const statusLine = [
    isPaid ? 'Paid' : isClosed ? 'Closed' : 'Expected',
    expense.dayIndex === null
      ? null
      : getDayDateLabel(trip.startDate, expense.dayIndex),
  ]
    .filter(Boolean)
    .join(' · ');
  const typedAmount = parseAmount(cameTo);

  const run = async (
    key: string,
    action: () => Promise<void>,
    fallback: string,
  ) => {
    setWorking(key);
    setIssue(null);
    try {
      await action();
    } catch (error) {
      console.error(error);
      setIssue({
        message: getErrorMessage(error, fallback),
        detail: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setWorking(null);
    }
  };

  const handleDelete = async () => {
    const confirmed = await confirm({
      title: 'Delete expense',
      message: `Delete "${expense.title}"? This action cannot be undone.`,
      confirmText: 'Delete',
      destructive: true,
    });
    if (confirmed) {
      await run('delete', onDelete, 'Unable to delete this expense.');
    }
  };

  const handlePrimary = () => {
    if (isPaid) {
      void run('paid', onMarkUnpaid, 'Unable to mark this expense as unpaid.');
    } else if (needsAmount) {
      if (isClosed && expense.amount !== null) {
        setCameTo(expense.amount.toFixed(2));
      }
      setIsAsking(true);
    } else {
      void run(
        'paid',
        () => onMarkPaid(),
        'Unable to mark this expense as paid.',
      );
    }
  };

  const footer = isAsking ? (
    <div className='flex gap-2 px-4 pb-4'>
      <Button
        type='button'
        variant='secondary'
        onClick={() => {
          setIsAsking(false);
          setIssue(null);
        }}
      >
        Back
      </Button>
      <Button
        type='button'
        className='flex-1'
        loading={working === 'paid'}
        disabled={typedAmount === null || working !== null}
        onClick={() =>
          void run(
            'paid',
            () => onMarkPaid(typedAmount ?? undefined),
            'Unable to mark this expense as paid.',
          )
        }
      >
        Mark paid
      </Button>
    </div>
  ) : (
    <div
      className={join(
        'flex gap-2 px-4 pb-4',
        isOpenClosed && 'flex-col-reverse',
      )}
    >
      {isOpenClosed && (
        <Button
          type='button'
          variant='secondary'
          loading={working === 'put-back'}
          disabled={working !== null}
          onClick={() =>
            void run('put-back', onPutBack, 'Unable to put this back.')
          }
        >
          Put it back
        </Button>
      )}
      <Button
        type='button'
        variant={isPaid ? 'secondary' : 'primary'}
        className='flex-1'
        loading={working === 'paid'}
        disabled={working !== null}
        onClick={handlePrimary}
      >
        {isPaid
          ? 'Mark as unpaid'
          : isClosed
            ? 'Enter what it really cost'
            : 'Mark paid'}
      </Button>
    </div>
  );

  return (
    <DetailSheet
      isOpen={isOpen}
      onClose={onClose}
      title={expense.title}
      footer={footer}
    >
      <div className='space-y-4'>
        <div>
          <p className='text-3xl font-semibold tabular-nums'>{expected}</p>
          <p className='text-muted-foreground text-sm'>{statusLine}</p>
          {isOpenClosed && (
            <p className='text-muted-foreground text-sm text-pretty'>
              Its day passed without a final amount, so it isn’t counted now.
            </p>
          )}
        </div>
        <p className='text-muted-foreground text-sm'>
          {getExpenseCategoryKeyLabel(getExpenseCategoryKey(expense))}
        </p>
        {expense.note && (
          <p className='text-sm text-pretty whitespace-pre-wrap'>
            {expense.note}
          </p>
        )}
        {isAsking && (
          <div className='space-y-1.5'>
            <Label>
              {isClosed ? 'What did it really cost?' : 'What did it come to?'}
            </Label>
            <MoneyInput
              variant='outline'
              ariaLabel='What it came to'
              placeholder='0.00'
              autoFocus={canFocusFieldOnOpen()}
              value={cameTo}
              onChange={setCameTo}
            />
            <p className='text-muted-foreground text-sm'>
              You expected {expected}
            </p>
          </div>
        )}
        <p className='text-muted-foreground flex items-start gap-1.5 text-sm'>
          <Lock className='mt-0.5 size-3.5 shrink-0' aria-hidden='true' />
          Only you can see this. It stays out of everyone’s list, totals and
          dues.
        </p>
        {!isAsking && (
          <div className='border-border divide-border divide-y rounded-xl border'>
            {[
              {
                key: 'modify',
                label: 'Change it',
                description: 'Title, amount, day or note',
                run: onModify,
                isDestructive: false,
              },
              {
                key: 'delete',
                label: 'Delete',
                description: 'Removes it for good',
                run: () => void handleDelete(),
                isDestructive: true,
              },
            ].map((action) => (
              <Button
                key={action.key}
                type='button'
                variant='tertiary'
                className='h-auto w-full flex-col items-start gap-0 px-3 py-2.5 text-left font-normal'
                onClick={action.run}
              >
                <span
                  className={join(
                    'text-sm font-medium',
                    action.isDestructive && 'text-destructive',
                  )}
                >
                  {action.label}
                </span>
                <span className='text-muted-foreground text-xs'>
                  {action.description}
                </span>
              </Button>
            ))}
          </div>
        )}
        {issue && (
          <div className='space-y-2'>
            <p role='alert' className='text-destructive text-sm'>
              {issue.message}
            </p>
            <DebugDetails message={issue.detail} />
          </div>
        )}
      </div>
    </DetailSheet>
  );
}

export default ExpenseDetails;
