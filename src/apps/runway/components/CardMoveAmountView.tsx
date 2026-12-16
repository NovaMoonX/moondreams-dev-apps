import { useRef, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import AmountHero from '@/components/AmountHero';
import BackLink from '@/components/BackLink';
import FoldedDateField from '@/components/FoldedDateField';
import ModalFooterActions from '@/components/ModalFooterActions';
import RevealChip from '@/components/RevealChip';
import { fromDateInputValue, toDateInputValue } from '@/utils/dateInputUtils';
import {
  centsToInputValue,
  formatCents,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import { ActionTitle } from '@apps/runway/components/ActionSection';
import HopRoute from '@apps/runway/components/HopRoute';
import { CARD_MOVE_WORDS, MAX_PURCHASE_CENTS } from '@apps/runway/constants';
import { useCardMoveWrites } from '@apps/runway/hooks/useCardMoveWrites';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import type { CardMoveRow } from '@apps/runway/store/selectors/cardMoveSelectors';
import type { Cents, DateOnly, OpenAccount } from '@apps/runway/types';
import { getAccountMoveName } from '@apps/runway/utils/accountText';

interface CardMoveAmountViewProps {
  row: CardMoveRow;
  dueOn: DateOnly;
  today: DateOnly;
  accounts: readonly OpenAccount[];
  /** What the bank asks at least by the due day, when it says. */
  minimumCents: Cents | null;
  /** The bank's statement balance for this due day, when it says. */
  statementCents: Cents | null;
  onBack: () => void;
}

/** "How much did you move?": the open amount ready to save, quick picks for what the bank asks, and the day it was moved; saving less leaves the rest open. */
function CardMoveAmountView({
  row,
  dueOn,
  today,
  accounts,
  minimumCents,
  statementCents,
  onBack,
}: CardMoveAmountViewProps) {
  const mask = useMaskedText();
  const writes = useCardMoveWrites();
  const [amount, setAmount] = useState(centsToInputValue(row.cents));
  const [day, setDay] = useState(toDateInputValue(today));
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const cents = parseMoneyToCents(amount);
  const movedOn = fromDateInputValue(day) ?? null;
  const blocker =
    cents === null || cents <= 0 || cents > MAX_PURCHASE_CENTS
      ? CARD_MOVE_WORDS.amountNeeded
      : movedOn === null
        ? CARD_MOVE_WORDS.dayNeeded
        : null;
  const nameOf = (id: string) => {
    const account = accounts.find((entry) => entry.id === id);
    return account ? getAccountMoveName(account, accounts) : '';
  };
  const save = async () => {
    if (cents === null || movedOn === null || isSavingRef.current) return;
    isSavingRef.current = true;
    setIsSaving(true);
    const isSaved = await writes.record(
      {
        cardId: row.cardId,
        dueOn,
        fromAccountId: row.fromAccountId,
        toAccountId: row.toAccountId,
        cents,
        movedOn,
      },
      mask(formatCents(cents)),
    );
    isSavingRef.current = false;
    setIsSaving(false);
    if (isSaved) onBack();
  };
  const picks = [
    minimumCents === null
      ? null
      : {
          cents: minimumCents,
          label: CARD_MOVE_WORDS.quickMinimum(formatCents(minimumCents)),
        },
    statementCents === null
      ? null
      : {
          cents: statementCents,
          label: CARD_MOVE_WORDS.quickStatement(formatCents(statementCents)),
        },
  ].flatMap((pick) => (pick === null ? [] : [pick]));
  return (
    <div className='flex flex-1 flex-col gap-3 [&_.form-footer]:mt-auto'>
      <BackLink onBack={onBack} />
      <ActionTitle>{CARD_MOVE_WORDS.recordTitle}</ActionTitle>
      <HopRoute
        fromAccountId={row.fromAccountId}
        fromName={nameOf(row.fromAccountId)}
        toAccountId={row.toAccountId}
        toName={nameOf(row.toAccountId)}
        accounts={accounts}
      />
      <AmountHero
        label={CARD_MOVE_WORDS.amountLabel}
        value={amount}
        onChange={setAmount}
        disabled={isSaving}
        suffix={mask(CARD_MOVE_WORDS.toMove(formatCents(row.cents)))}
      />
      {picks.length > 0 && (
        <div className='flex flex-wrap gap-2'>
          {picks.map((pick) => (
            <RevealChip
              key={pick.label}
              onClick={() => setAmount(centsToInputValue(pick.cents))}
            >
              {mask(pick.label)}
            </RevealChip>
          ))}
        </div>
      )}
      <FoldedDateField
        label={CARD_MOVE_WORDS.dayLabel}
        value={day}
        onChange={setDay}
        todayValue={toDateInputValue(today)}
        max={toDateInputValue(today)}
        disabled={isSaving}
      />
      <ModalFooterActions
        note={blocker}
        cancelAction={
          <Button
            type='button'
            variant='secondary'
            onClick={onBack}
            disabled={isSaving}
          >
            {CARD_MOVE_WORDS.cancel}
          </Button>
        }
        rightActions={
          <Button
            type='button'
            className='whitespace-nowrap max-sm:px-3'
            loading={isSaving}
            disabled={isSaving || blocker !== null}
            onClick={() => void save()}
          >
            {CARD_MOVE_WORDS.recordAction}
          </Button>
        }
      />
    </div>
  );
}

export default CardMoveAmountView;
