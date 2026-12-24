import { describePaidEffect } from '@apps/runway/utils/billFill';
import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import AmountHero from '@/components/AmountHero';
import FormSheet from '@/components/FormSheet';
import InlineNotice from '@/components/InlineNotice';
import ModalFooterActions from '@/components/ModalFooterActions';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import {
  formatCents,
  parseMoneyToCents,
  formatCentsShort,
} from '@/utils/moneyUtils';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  CARD_WORDS,
  CHECKLIST_WORDS,
  MAX_PURCHASE_CENTS,
  AUTO_PAY_WORDS,
  PAID_AMOUNT_WORDS,
  VARIES_HINT,
} from '@apps/runway/constants';
import type { PaidAmountPayment } from '@apps/runway/hooks/paidAmountPayment';
import type { Cents, MoneyRange } from '@apps/runway/types';
import { formatRange } from '@apps/runway/utils/rangeText';

interface PaidAmountSheetProps {
  payment: PaidAmountPayment;
  /** Writes the mark with what it came to; resolves true once it is written or there is nothing more to do. */
  onMark: (amountCents: Cents) => Promise<boolean>;
  onClose: () => void;
  /** Changes the amount of a payment the app already marked paid: no notice about money set aside, and the button says Save. */
  isCorrection?: boolean;
}

/** Asks what a payment whose amount varies came to before it is marked paid, and says where any difference goes. */
function PaidAmountSheet({
  payment,
  onMark,
  onClose,
  isCorrection = false,
}: PaidAmountSheetProps) {
  const { isHidden } = useValuesHidden();
  const { name, cardName } = payment;
  const [amount, setAmount] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cents = parseMoneyToCents(amount);
  const paidCents =
    cents !== null && cents > 0 && cents <= MAX_PURCHASE_CENTS ? cents : null;
  const heldCents = paidCents === null ? 0 : payment.getHeldCents(paidCents);
  const leftCents = Math.max(0, payment.heldMostCents - heldCents);
  const isPaidElsewhere = payment.isPaid && !isSaving;
  const requestClose = useDiscardGuard({
    isDirty: amount !== '' && !isPaidElsewhere,
    onClose,
    isBusy: isSaving,
  });

  const getNotice = () => {
    if (paidCents === null || isHidden || isCorrection) return null;
    const effect = payment.getEffect?.(paidCents);
    const getPlainLines = () => {
      if (paidCents <= heldCents) return [];
      const fromFreeCents = paidCents - heldCents;
      return [
        fromFreeCents === paidCents
          ? PAID_AMOUNT_WORDS.allFromFree
          : PAID_AMOUNT_WORDS.fromFree(formatCents(fromFreeCents)),
      ];
    };
    const sentences = effect
      ? describePaidEffect(effect, formatCentsShort, {
          isDone: false,
          isHidden,
        })
      : getPlainLines();
    // The card takes one of the notice's two sentences.
    const lines = (
      cardName !== null && sentences.length > 1
        ? [sentences.join(', and ')]
        : sentences
    ).map((line) => (line.endsWith('.') ? line : `${line}.`));
    const staysText =
      leftCents === 0
        ? null
        : PAID_AMOUNT_WORDS.stays(
            formatCentsShort(leftCents),
            payment.keeperName,
          );
    if (cardName !== null) {
      const rest =
        lines.length > 0 || staysText === null ? lines : [`${staysText}.`];
      return (
        <InlineNotice tone='info'>
          {rest.length > 0
            ? [`${CARD_WORDS.chargedTo(cardName)}.`, ...rest].join(' ')
            : CARD_WORDS.chargedTo(cardName)}
        </InlineNotice>
      );
    }
    if (lines.length > 0)
      return <InlineNotice tone='warning'>{lines.join(' ')}</InlineNotice>;
    return staysText === null ? null : (
      <InlineNotice tone='info'>{staysText}</InlineNotice>
    );
  };

  const handleMark = async () => {
    if (paidCents === null) return;
    setError(null);
    setIsSaving(true);
    const isDone = await onMark(paidCents);
    if (isDone) {
      onClose();
      return;
    }
    setIsSaving(false);
    setError(PAID_AMOUNT_WORDS.failed);
  };

  const getRangeHint = (range: MoneyRange) => {
    const usual = formatRange(range);
    if (paidCents !== null && paidCents > range.highCents)
      return PAID_AMOUNT_WORDS.aboveRange(usual);
    if (paidCents !== null && paidCents < range.lowCents)
      return PAID_AMOUNT_WORDS.belowRange(usual);
    return VARIES_HINT(usual);
  };

  const getFooterNote = () => {
    if (isPaidElsewhere) return null;
    if (error) return error;
    return paidCents === null ? PAID_AMOUNT_WORDS.needsAmount : null;
  };

  return (
    <FormSheet
      isOpen
      onClose={requestClose}
      title={PAID_AMOUNT_WORDS.title(name)}
      actions={<ValuesEyeButton />}
    >
      <div className='space-y-5'>
        <div className='space-y-3'>
          <AmountHero
            label={PAID_AMOUNT_WORDS.amount}
            value={amount}
            onChange={setAmount}
            autoFocus
            disabled={isSaving}
            hint={
              payment.range && (
                <MaskedText>{getRangeHint(payment.range)}</MaskedText>
              )
            }
          />
          {/* A bottom-edge sheet's top moves when the notice or footer note appears; this holds their height. */}
          <div className={getFooterNote() ? 'min-h-[5.5rem]' : 'min-h-[7rem]'}>
            {isPaidElsewhere ? (
              <InlineNotice tone='info'>
                {PAID_AMOUNT_WORDS.alreadyPaid(name)}
              </InlineNotice>
            ) : isCorrection && payment.range ? (
              <InlineNotice tone='info'>
                <MaskedText>
                  {AUTO_PAY_WORDS.countedAt(
                    formatCents(payment.range.highCents),
                  )}
                </MaskedText>
              </InlineNotice>
            ) : (
              getNotice()
            )}
          </div>
        </div>
        <ModalFooterActions
          note={getFooterNote()}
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
              disabled={isSaving || (!isPaidElsewhere && paidCents === null)}
              onClick={() => (isPaidElsewhere ? onClose() : void handleMark())}
            >
              {isPaidElsewhere
                ? 'Close'
                : isCorrection
                  ? AUTO_PAY_WORDS.save
                  : CHECKLIST_WORDS.markPaid}
            </Button>
          }
        />
      </div>
    </FormSheet>
  );
}

export default PaidAmountSheet;
