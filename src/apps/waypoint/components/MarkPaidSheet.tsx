import { useMemo, useState } from 'react';

import { Button, Label } from '@moondreamsdev/dreamer-ui/components';

import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import MoneyInput from '@/components/MoneyInput';
import { PayerPills } from '@apps/waypoint/components/PayerChip';
import { usePayerMembers } from '@apps/waypoint/hooks/usePayerMembers';
import type { TripExpense, TripSpace } from '@apps/waypoint/types';
import {
  EACH_OWN,
  type PayerChoice,
} from '@apps/waypoint/utils/closeOutBatches';
import {
  formatMoney,
  formatMoneyRange,
  parseAmount,
} from '@apps/waypoint/utils/expensePrice';
import {
  getEarlyPayments,
  getMemberShareRange,
  getSplitMemberIds,
} from '@apps/waypoint/utils/splitCalculators';

export interface MarkExpensePaidValues {
  payerUid: string | null;
  paidAmount: number | null;
  knownAmount: number | null;
}

interface MarkPaidSheetProps {
  isOpen: boolean;
  trip: TripSpace;
  expense: TripExpense | null;
  /** Its day passed without a final amount, so the amount is asked even for an exact one. */
  isClosed?: boolean;
  currentUserId: string;
  error?: string | null;
  isSubmitting?: boolean;
  onSubmit: (values: MarkExpensePaidValues) => Promise<void> | void;
  onClose: () => void;
}

/** Asks who paid an expense that is still expected, and the final amount when it was a range or its day passed. */
function MarkPaidSheet({
  isOpen,
  trip,
  expense,
  isClosed = false,
  currentUserId,
  error: submitError = null,
  isSubmitting = false,
  onSubmit,
  onClose,
}: MarkPaidSheetProps) {
  const memberIds = useMemo(() => Object.keys(trip.members), [trip.members]);
  const members = usePayerMembers(memberIds, currentUserId);
  const [payer, setPayer] = useState<PayerChoice>(
    expense?.payerUid ?? currentUserId,
  );
  const [cameTo, setCameTo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const isRange = expense?.amount === null;
  const hasAmountBox = isRange || isClosed;
  const basis = expense?.isPerPerson ? 'each' : 'total';
  const memberName = (uid: string) =>
    members.find((member) => member.uid === uid)?.name ?? 'Trip member';
  const payerName = payer === currentUserId ? 'you' : memberName(payer);
  const typedAmount = parseAmount(cameTo);
  const isValidAmount = typedAmount !== null;
  const isFormComplete = !hasAmountBox || isValidAmount;
  const sharers = expense ? getSplitMemberIds(expense, memberIds) : [];
  const knownAmount = hasAmountBox ? typedAmount : (expense?.amount ?? null);
  const eachShare =
    knownAmount === null || sharers.length === 0
      ? null
      : expense?.isPerPerson
        ? knownAmount
        : knownAmount / sharers.length;
  const isEvenSplit = (expense?.splitAmounts ?? null) === null;
  const expectedText =
    expense === null
      ? ''
      : `You expected ${isRange ? formatMoneyRange(expense.amountMin ?? 0, expense.amountMax ?? 0) : formatMoney(expense.amount ?? 0)} ${basis}`;
  const metaParts = expense
    ? [
        isRange
          ? formatMoneyRange(expense.amountMin ?? 0, expense.amountMax ?? 0)
          : formatMoney(expense.amount ?? 0),
        expense.isPerPerson ? 'each' : null,
        sharers.length > 1 ? `split among ${sharers.length}` : null,
      ]
    : [];
  const earlyPayers = Object.entries(
    expense ? getEarlyPayments(expense) : {},
  ).filter(([, payment]) => !payment.isReturned);
  const getOwesLine = () => {
    if (payer === EACH_OWN) {
      return earlyPayers.length > 0
        ? 'Everyone covers their own share.'
        : 'Nobody owes anyone for this.';
    }
    if (sharers.filter((uid) => uid !== payer).length === 0) {
      return null;
    }
    return eachShare !== null && isEvenSplit
      ? `Everyone else owes ${payerName} ${formatMoney(eachShare)}.`
      : `Everyone else owes ${payerName} their share.`;
  };
  const owesLine = getOwesLine();
  const getEarlyLine = ([uid, payment]: (typeof earlyPayers)[number]) => {
    if (expense === null) return '';
    const sender = memberName(uid);
    const recipient = memberName(payment.toUid);
    const amount = formatMoney(payment.amount);
    const sent = `${sender} already sent ${recipient} ${amount} for this.`;
    if (payment.toUid !== payer) {
      return `${sent} ${recipient} still owes ${sender} ${amount} back.`;
    }
    const share =
      getMemberShareRange(
        {
          ...expense,
          status: 'PAID',
          payerUid: payer,
          amount: knownAmount ?? expense.amount,
        },
        memberIds,
        uid,
      )?.max ?? 0;
    const excess = payment.amount - share;
    return excess > 0.005
      ? `${sent} It counts toward ${sender}’s share. ${recipient} owes ${sender} ${formatMoney(excess)} back.`
      : `${sent} It counts toward ${sender}’s share.`;
  };
  const isSplitReset =
    isClosed &&
    !isRange &&
    !isEvenSplit &&
    isValidAmount &&
    typedAmount !== expense?.amount;

  const handleSubmit = async () => {
    if (!isFormComplete) {
      setError(
        isClosed ? 'Enter what it really cost.' : 'Enter what it came to.',
      );
      return;
    }
    setError(null);
    await onSubmit({
      payerUid: payer === EACH_OWN ? null : payer,
      paidAmount: null,
      knownAmount: hasAmountBox ? typedAmount : null,
    });
  };

  const shownError = error ?? submitError;
  const getFooterNote = () => {
    if (!isFormComplete) {
      return 'Enter what it came to.';
    }
    return payer === EACH_OWN
      ? null
      : `Once it’s marked paid by ${payerName}, only ${payerName} can change or delete it.`;
  };

  return (
    <FormSheet
      isOpen={isOpen}
      onClose={onClose}
      title={expense ? `Who paid for ${expense.title}?` : 'Who paid?'}
    >
      <div className='scroll-cue space-y-5 pb-4 max-sm:max-h-[calc(100dvh-17rem)] max-sm:overflow-y-auto'>
        <p className='text-muted-foreground text-sm'>
          {metaParts.filter(Boolean).join(' · ')}
          {isClosed &&
            ` · closed because its day passed without a final amount`}
        </p>
        {hasAmountBox && (
          <div className='space-y-1.5'>
            <Label>
              {isClosed && !isRange
                ? 'What did it really cost?'
                : 'What did it come to?'}
            </Label>
            <div className='flex items-center gap-3'>
              <MoneyInput
                variant='outline'
                ariaLabel={`What it came to, ${basis}`}
                placeholder='0.00'
                wrapperClassName='flex-1'
                value={cameTo}
                onChange={setCameTo}
              />
              <span className='text-muted-foreground'>{basis}</span>
            </div>
            <p className='text-muted-foreground text-sm'>{expectedText}</p>
          </div>
        )}
        <div className='space-y-2'>
          <Label>Who paid?</Label>
          <PayerPills
            label='Who paid'
            members={members}
            value={payer}
            onPick={setPayer}
          />
          {owesLine && <p className='text-base'>{owesLine}</p>}
        </div>
        {earlyPayers.length > 0 && (
          <p className='bg-muted/50 rounded-lg p-3 text-sm'>
            {earlyPayers.map(getEarlyLine).join(' ')}
          </p>
        )}
        {isSplitReset && (
          <p className='text-muted-foreground text-sm'>
            The custom split goes back to even, since its shares added up to the
            old amount.
          </p>
        )}
      </div>
      <ModalFooterActions
        top={
          shownError && (
            <p className='text-destructive mb-2 text-sm' role='alert'>
              {shownError}
            </p>
          )
        }
        note={getFooterNote()}
        cancelAction={
          <Button type='button' variant='secondary' onClick={onClose}>
            Cancel
          </Button>
        }
        rightActions={
          <Button
            type='button'
            loading={isSubmitting}
            disabled={isSubmitting || !isFormComplete}
            onClick={() => void handleSubmit()}
          >
            {isSubmitting ? 'Marking…' : 'Mark paid'}
          </Button>
        }
      />
    </FormSheet>
  );
}

export default MarkPaidSheet;
