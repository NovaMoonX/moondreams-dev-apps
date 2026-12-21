import { useMemo, useState } from 'react';

import {
  Button,
  Form,
  FormFactories,
  Modal,
} from '@moondreamsdev/dreamer-ui/components';
import type { FormField } from '@moondreamsdev/dreamer-ui/components';

import { useSheetHistory } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { PillGroup } from '@/components/PillGroup';
import { useUserInfo } from '@/hooks/useUserInfo';
import type { TripExpense, TripSpace } from '@apps/waypoint/types';
import {
  getEarlyPayments,
  getPerPersonMultiplier,
  getSplitMemberIds,
} from '@apps/waypoint/utils/splitCalculators';

const PAID_BY_EACH_PERSON = '';

interface MarkExpensePaidFormData {
  payerUid: string;
  paidAmount: string;
}

export interface MarkExpensePaidValues {
  payerUid: string | null;
  paidAmount: number | null;
  knownAmount: number | null;
}

interface MarkExpensePaidModalProps {
  isOpen: boolean;
  trip: TripSpace;
  expense: TripExpense | null;
  /** Opened from a closed expense: the amount box shows, labelled by its basis, to enter what it really cost. */
  isClosed?: boolean;
  /** Who is preselected as having paid. */
  currentUserId: string;
  /** A failure of the last attempt, shown in the sheet so it never lands behind it. */
  error?: string | null;
  isSubmitting?: boolean;
  onSubmit: (values: MarkExpensePaidValues) => Promise<void> | void;
  onClose: () => void;
}

const { input, custom } = FormFactories;

function MarkExpensePaidModal({
  isOpen,
  trip,
  expense,
  isClosed = false,
  currentUserId,
  error: submitError = null,
  isSubmitting = false,
  onSubmit,
  onClose,
}: MarkExpensePaidModalProps) {
  const memberIds = Object.keys(trip.members);
  const memberInfo = useUserInfo(memberIds);
  const initialData: MarkExpensePaidFormData = {
    payerUid: expense?.payerUid ?? currentUserId,
    paidAmount: '',
  };
  const isRange = expense?.amount === null;
  const hasAmountBox = isRange || isClosed;
  const expectedRange =
    isClosed && expense
      ? `You expected ${(isRange
          ? [expense.amountMin ?? 0, expense.amountMax ?? 0]
          : [expense.amount ?? 0]
        )
          .map((value) =>
            new Intl.NumberFormat(undefined, {
              style: 'currency',
              currency: expense.currency,
            }).format(value),
          )
          .join('\u2013')}`
      : null;
  const isPerPerson = expense?.isPerPerson ?? false;
  const headcount = expense
    ? getPerPersonMultiplier(expense, getSplitMemberIds(expense, memberIds))
    : 1;
  // A paid expense is usually a known amount by now, so converting the range to one is the
  // default path — "keep the estimate" is the opt-out, not the other way around.
  const [keepAsRange, setKeepAsRange] = useState(false);
  const [openedData] = useState(initialData);
  const [formData, setFormData] = useState(initialData);
  const [error, setError] = useState<string | null>(null);
  const requestClose = useDiscardGuard({
    isDirty:
      isOpen &&
      (formData.payerUid !== openedData.payerUid ||
        formData.paidAmount.trim() !== '' ||
        keepAsRange),
    onClose,
    isBusy: isSubmitting,
  });
  const { dialogId, onDialogClose } = useSheetHistory(isOpen, requestClose);
  const memberLabel = (uid: string) =>
    memberInfo?.map[uid]?.displayName || 'Trip member';
  const earlyPayers = Object.entries(
    expense ? getEarlyPayments(expense) : {},
  ).filter(([, payment]) => !payment.isReturned);
  const earlyPaidElsewhere = earlyPayers.filter(
    ([, payment]) => payment.toUid !== (formData.payerUid || null),
  );
  const parsedAmount = Number(formData.paidAmount.trim());
  const isValidAmount =
    formData.paidAmount.trim() !== '' &&
    Number.isFinite(parsedAmount) &&
    parsedAmount >= 0;
  const isFormComplete =
    !hasAmountBox || (isRange && keepAsRange) || isValidAmount;
  const isSplitReset =
    isClosed &&
    !isRange &&
    (expense?.splitAmounts ?? null) !== null &&
    isValidAmount &&
    parsedAmount !== expense?.amount;

  const fields = useMemo(() => {
    const nextFields: FormField[] = [
      custom({
        name: 'payerUid',
        label: 'Paid by',
        renderComponent: (props) => (
          <PillGroup
            label='Paid by'
            options={[
              { value: PAID_BY_EACH_PERSON, label: 'Each person' },
              ...memberIds.map((uid) => ({
                value: uid,
                label: memberInfo?.map[uid]?.displayName || 'Trip member',
              })),
            ]}
            value={props.value as string}
            onChange={(next) => props.onValueChange(next)}
          />
        ),
      }),
    ];

    if (hasAmountBox) {
      nextFields.push(
        input({
          name: 'paidAmount',
          label: isClosed
            ? `What it really cost (${isPerPerson ? 'each' : 'total'})`
            : isPerPerson
              ? 'What each person paid'
              : 'What the group paid',
          type: 'number',
          placeholder: keepAsRange
            ? 'Leave blank to keep the estimated range'
            : (expectedRange ?? '0.00'),
          variant: 'outline',
        }),
      );
    }

    return nextFields;
  }, [
    expectedRange,
    hasAmountBox,
    isClosed,
    isPerPerson,
    keepAsRange,
    memberIds,
    memberInfo,
  ]);

  const handleSubmit = async (data: MarkExpensePaidFormData) => {
    if (!isFormComplete) {
      setError(
        isClosed
          ? 'Enter what it really cost.'
          : 'Enter the amount paid, or choose to keep this as an estimated range.',
      );
      return;
    }

    setError(null);
    await onSubmit({
      payerUid: data.payerUid === PAID_BY_EACH_PERSON ? null : data.payerUid,
      paidAmount: isRange && keepAsRange && isValidAmount ? parsedAmount : null,
      knownAmount:
        hasAmountBox && !(isRange && keepAsRange) && isValidAmount
          ? parsedAmount
          : null,
    });
  };

  return (
    <Modal
      id={dialogId}
      isOpen={isOpen}
      onClose={onDialogClose}
      title={isClosed && expense ? `Who paid for ${expense.title}?` : 'Paid'}
    >
      {isClosed && (
        <p className='text-muted-foreground mb-4 text-sm'>
          {expense?.title} was closed because its day passed without a final
          amount.
        </p>
      )}
      {isRange && !isClosed && (
        <p className='text-muted-foreground mb-4 text-sm'>
          {expense?.title} was estimated as a range.{' '}
          {keepAsRange
            ? 'Enter what was actually paid, or leave it blank to keep the estimate.'
            : "Enter what was actually paid and we'll replace the estimate with it."}
          {isPerPerson &&
            ` We'll multiply it by ${headcount} ${headcount === 1 ? 'person' : 'people'}.`}
        </p>
      )}
      {earlyPayers.length > 0 && (
        <p className='bg-muted/50 mb-4 rounded-lg p-3 text-sm'>
          {earlyPayers
            .map(
              ([uid, payment]) =>
                `${memberLabel(uid)} already sent ${memberLabel(payment.toUid)} money for this.`,
            )
            .join(' ')}{' '}
          {earlyPaidElsewhere.length === 0
            ? 'It will be counted toward their share.'
            : `If ${memberLabel(earlyPaidElsewhere[0][1].toUid)} isn't who paid, they'll still owe it back.`}
        </p>
      )}
      <Form
        id='waypoint-mark-expense-paid'
        form={fields}
        initialData={initialData}
        columns={1}
        spacing='normal'
        onDataChange={(data) => setFormData(data as MarkExpensePaidFormData)}
        onSubmit={(data) => void handleSubmit(data as MarkExpensePaidFormData)}
        submitButton={
          <div className='col-span-full space-y-3'>
            {isRange && !isClosed && (
              <Button
                type='button'
                variant='link'
                size='sm'
                className='h-auto p-0'
                onClick={() => setKeepAsRange((current) => !current)}
              >
                {keepAsRange
                  ? 'Enter a known amount instead'
                  : 'Keep as an estimated range instead'}
              </Button>
            )}
            {isSplitReset && (
              <p className='text-muted-foreground text-sm'>
                The custom split goes back to even, since its shares added up to
                the old amount.
              </p>
            )}
            {formData.payerUid !== PAID_BY_EACH_PERSON &&
              formData.payerUid !== currentUserId && (
                <p className='text-muted-foreground text-sm'>
                  Once it&apos;s marked paid by {memberLabel(formData.payerUid)}
                  , only they can change or delete it.
                </p>
              )}
            {(error ?? submitError) && (
              <p className='text-destructive text-sm'>{error ?? submitError}</p>
            )}
            <div className='flex justify-end gap-2'>
              <Button type='button' variant='secondary' onClick={requestClose}>
                Cancel
              </Button>
              <Button
                type='submit'
                loading={isSubmitting}
                disabled={isSubmitting || !isFormComplete}
              >
                {isSubmitting ? 'Marking…' : 'Mark paid'}
              </Button>
            </div>
          </div>
        }
      />
    </Modal>
  );
}

export default MarkExpensePaidModal;
