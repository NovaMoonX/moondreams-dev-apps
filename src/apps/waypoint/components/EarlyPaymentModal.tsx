import { useState } from 'react';

import { Button, Label } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import DeleteIconButton from '@/components/DeleteIconButton';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import AmountHero from '@/components/AmountHero';
import DebugDetails from '@/components/DebugDetails';
import { PillGroup } from '@/components/PillGroup';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useUserInfo } from '@/hooks/useUserInfo';
import { getErrorMessage } from '@/utils/errorUtils';
import { toTwoDecimalAmount } from '@/utils/moneyUtils';
import type { TripExpense, TripSpace } from '@apps/waypoint/types';
import {
  getEarlyPaymentLimit,
  getEarlyPayments,
} from '@apps/waypoint/utils/splitCalculators';

interface EarlyPaymentModalProps {
  isOpen: boolean;
  trip: TripSpace;
  expense: TripExpense | null;
  currentUserId: string;
  formatAmount: (amount: number) => string;
  onSubmit: (values: { toUid: string; amount: number }) => Promise<void>;
  onRemove: () => Promise<void>;
  onClose: () => void;
}

function EarlyPaymentModal({
  isOpen,
  trip,
  expense,
  currentUserId,
  formatAmount,
  onSubmit,
  onRemove,
  onClose,
}: EarlyPaymentModalProps) {
  const { confirm } = useActionModal();
  const memberIds = Object.keys(trip.members);
  const recipientIds = memberIds.filter((uid) => uid !== currentUserId);
  const memberInfo = useUserInfo(memberIds);
  const memberLabel = (uid: string) => {
    const name = memberInfo?.map[uid]?.displayName?.trim() ?? '';
    return name === '' || name.includes('@') ? 'Trip member' : name;
  };
  const firstNameOf = (uid: string) =>
    uid === '' ? null : (memberLabel(uid).split(/\s+/)[0] ?? memberLabel(uid));
  const existing = expense
    ? (getEarlyPayments(expense)[currentUserId] ?? null)
    : null;
  const limit = expense
    ? getEarlyPaymentLimit(expense, memberIds, currentUserId)
    : null;
  const share = limit?.canPayEarly ? limit.share : null;
  const isEstimate = share !== null && share.min !== share.max;
  const [opened] = useState(() => ({
    toUid:
      existing?.toUid ?? (recipientIds.length === 1 ? recipientIds[0] : ''),
    amountText: existing
      ? existing.amount.toFixed(2)
      : share && share.min > 0
        ? share.min.toFixed(2)
        : '',
  }));
  const [toUid, setToUid] = useState(opened.toUid);
  const [amountText, setAmountText] = useState(opened.amountText);
  const [isOther, setIsOther] = useState(false);
  const [otherFocusCount, setOtherFocusCount] = useState(0);
  const [error, setError] = useState<{ plain: string; raw: string } | null>(
    null,
  );
  const [isSaving, setIsSaving] = useState(false);
  const requestClose = useDiscardGuard({
    isDirty: toUid !== opened.toUid || amountText !== opened.amountText,
    onClose,
    isBusy: isSaving,
  });

  if (!expense) {
    return null;
  }

  const amount = Number(toTwoDecimalAmount(amountText));
  const isAmountValid =
    amountText.trim() !== '' && Number.isFinite(amount) && amount > 0;
  const getAmountError = () => {
    if (amountText.trim() === '' || !share || !isAmountValid) {
      return undefined;
    }
    return amount > share.max + 0.005
      ? `That's more than your share (${formatAmount(share.max)}). You can only pay ahead for your own part.`
      : undefined;
  };
  const amountError = getAmountError();
  const canSave =
    limit?.canPayEarly === true &&
    toUid !== '' &&
    isAmountValid &&
    amountError === undefined;

  const run = async (action: () => Promise<void>, fallback: string) => {
    setIsSaving(true);
    setError(null);
    try {
      await action();
    } catch (actionError) {
      setError({
        plain: getErrorMessage(actionError, fallback),
        raw:
          actionError instanceof Error
            ? actionError.message
            : String(actionError),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemove = async () => {
    const confirmed = await confirm({
      title: 'Remove early payment',
      message: `Remove the ${formatAmount(existing?.amount ?? 0)} you sent ${memberLabel(existing?.toUid ?? '')}? It will stop counting in the Dues summary.`,
      destructive: true,
    });
    if (confirmed) {
      await run(onRemove, 'Unable to remove this early payment.');
    }
  };

  const defaultShare = share && share.min > 0 ? share.min : 0;
  const halfShare = Math.round(defaultShare * 50) / 100;
  const matches = (value: number) =>
    isAmountValid && Math.abs(amount - value) < 0.005;
  const getChoice = (): 'share' | 'half' | 'other' | null => {
    if (isOther) return 'other';
    if (matches(defaultShare)) return 'share';
    if (matches(halfShare)) return 'half';
    return amountText.trim() === '' ? null : 'other';
  };
  const amountChoices = [
    ...(defaultShare > 0
      ? [
          {
            value: 'share' as const,
            label: `Your share · ${formatAmount(defaultShare)}`,
          },
          {
            value: 'half' as const,
            label: `Half · ${formatAmount(halfShare)}`,
          },
        ]
      : []),
    { value: 'other' as const, label: 'Other…' },
  ];
  const handleChoice = (choice: 'share' | 'half' | 'other') => {
    setIsOther(choice === 'other');
    if (choice === 'other') {
      setOtherFocusCount((count) => count + 1);
      return;
    }
    setAmountText((choice === 'share' ? defaultShare : halfShare).toFixed(2));
  };
  const recipientName = firstNameOf(toUid);
  const shareText = share
    ? isEstimate
      ? `${formatAmount(share.min)}–${formatAmount(share.max)}`
      : formatAmount(share.max)
    : '';

  return (
    <FormSheet
      isOpen={isOpen}
      onClose={requestClose}
      title={`Pay ${recipientName ?? 'someone'} early for ${expense.title}`}
    >
      <div className='space-y-5'>
        {limit && !limit.canPayEarly ? (
          <p className='text-muted-foreground text-sm'>{limit.reason}</p>
        ) : (
          <>
            <p className='text-muted-foreground text-sm'>
              Your share · {shareText}
            </p>
            {recipientIds.length > 1 && (
              <div className='space-y-2'>
                <Label>Who did you pay?</Label>
                <PillGroup
                  label='Who did you pay'
                  options={recipientIds.map((uid) => ({
                    value: uid,
                    label: memberLabel(uid),
                  }))}
                  value={toUid === '' ? null : toUid}
                  onChange={setToUid}
                />
                <p className='text-muted-foreground min-h-4 text-xs'>
                  {toUid === '' ? 'Pick who you paid to continue.' : ''}
                </p>
              </div>
            )}
            <div className='space-y-3'>
              <AmountHero
                key={otherFocusCount}
                label='Amount you sent'
                value={amountText}
                onChange={setAmountText}
                focusOnOpen={otherFocusCount > 0}
                errorMessage={amountError}
                hint={
                  isEstimate
                    ? 'If your final share comes in lower, the difference stays as money they owe you.'
                    : undefined
                }
              />
              {defaultShare > 0 && (
                <PillGroup
                  label='How much'
                  isThin
                  options={amountChoices}
                  value={getChoice()}
                  onChange={handleChoice}
                />
              )}
            </div>
            <p className='text-muted-foreground text-sm'>
              {recipientName ?? 'Whoever you pay'} holds it until{' '}
              {expense.title} is paid. If someone else pays it, they still owe
              it back to you.
            </p>
          </>
        )}
        <ModalFooterActions
          top={
            error && (
              <div className='mb-2 space-y-1'>
                <p className='text-destructive text-sm' role='alert'>
                  {error.plain}
                </p>
                <DebugDetails message={error.raw} />
              </div>
            )
          }
          leftActions={
            existing && (
              <DeleteIconButton
                label='Remove early payment'
                disabled={isSaving}
                onClick={() => void handleRemove()}
              />
            )
          }
          cancelAction={
            <Button
              type='button'
              variant='secondary'
              onClick={requestClose}
              disabled={isSaving}
            >
              Cancel
            </Button>
          }
          rightActions={
            <Button
              type='button'
              loading={isSaving}
              disabled={isSaving || !canSave}
              onClick={() =>
                void run(
                  () => onSubmit({ toUid, amount }),
                  'Unable to save this early payment.',
                )
              }
            >
              {isAmountValid && recipientName
                ? `Mark ${formatAmount(amount)} sent`
                : 'Mark as sent'}
            </Button>
          }
        />
      </div>
    </FormSheet>
  );
}

export default EarlyPaymentModal;
