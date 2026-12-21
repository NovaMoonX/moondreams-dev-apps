import { useState, type RefObject } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import AmountHero from '@/components/AmountHero';
import BackLink from '@/components/BackLink';
import CodeChip from '@/components/CodeChip';
import FoldedDateField from '@/components/FoldedDateField';
import ModalFooterActions from '@/components/ModalFooterActions';
import RevealChip from '@/components/RevealChip';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { fromDateInputValue, toDateInputValue } from '@/utils/dateInputUtils';
import {
  centsToInputValue,
  formatCents,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import { ActionTitle } from '@apps/runway/components/ActionSection';
import AvailableChip from '@apps/runway/components/AvailableChip';
import HopRoute from '@apps/runway/components/HopRoute';
import { getCardMoveCode } from '@apps/runway/engine/cardMoveCodes';
import {
  ACCOUNT_MOVE_WORDS,
  CARD_MOVE_WORDS,
  MAX_PURCHASE_CENTS,
  MOVE_MONEY_WORDS,
} from '@apps/runway/constants';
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
  onClose: () => void;
  /** Filled with this view's guarded close while it is open, for the sheet's own close. */
  closeRef: RefObject<(() => void) | null>;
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
  onClose,
  closeRef,
}: CardMoveAmountViewProps) {
  const mask = useMaskedText();
  const writes = useCardMoveWrites();
  const { isHidden } = useValuesHidden();
  // Null until the person types or picks, so the open figure shows only while amounts are shown.
  const [typed, setTyped] = useState<string | null>(null);
  const amount = typed ?? (isHidden ? '' : centsToInputValue(row.cents));
  const setAmount = setTyped;
  const [day, setDay] = useState(toDateInputValue(today));
  const isDirty = typed !== null || day !== toDateInputValue(today);
  const requestBack = useDiscardGuard({ isDirty, onClose: onBack });

  useDiscardGuard({ isDirty, onClose, closeRef });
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
  const code = getCardMoveCode(row.cardId, dueOn, row, accounts);
  const save = () => {
    if (cents === null || movedOn === null) return;
    const isSaved = writes.record(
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
      <BackLink onBack={requestBack} />
      <ActionTitle>{CARD_MOVE_WORDS.recordTitle}</ActionTitle>
      <HopRoute
        fromAccountId={row.fromAccountId}
        fromName={nameOf(row.fromAccountId)}
        toAccountId={row.toAccountId}
        toName={nameOf(row.toAccountId)}
        accounts={accounts}
      />
      {code === null ? (
        <p className='text-muted-foreground text-sm'>
          {MOVE_MONEY_WORDS.noCode}
        </p>
      ) : (
        <div className='space-y-1.5'>
          <CodeChip code={code} label={ACCOUNT_MOVE_WORDS.copyCode} />
          <p className='text-muted-foreground text-sm'>
            {MOVE_MONEY_WORDS.codeHelp}
          </p>
        </div>
      )}
      <AmountHero
        label={CARD_MOVE_WORDS.amountLabel}
        value={amount}
        onChange={setAmount}
      />
      <div className='flex flex-wrap justify-center gap-2'>
        <AvailableChip
          cents={row.cents}
          words={CARD_MOVE_WORDS.toMove}
          onUse={setAmount}
          current={amount}
        />
      </div>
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
      />
      <ModalFooterActions
        note={blocker}
        cancelAction={
          <Button type='button' variant='secondary' onClick={requestBack}>
            {CARD_MOVE_WORDS.cancel}
          </Button>
        }
        rightActions={
          <Button
            type='button'
            className='whitespace-nowrap max-sm:px-3'
            disabled={blocker !== null}
            onClick={save}
          >
            {CARD_MOVE_WORDS.recordAction}
          </Button>
        }
      />
    </div>
  );
}

export default CardMoveAmountView;
