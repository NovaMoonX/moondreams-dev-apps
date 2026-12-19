import { useState, type ComponentProps } from 'react';
import { ChevronRight, FileText, ReceiptText, Undo2 } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import FormSheet from '@/components/FormSheet';
import InlineNotice from '@/components/InlineNotice';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import ActionChips from '@/components/ActionChips';
import ItemRow from '@apps/runway/components/ItemRow';
import {
  formatDateOrdinalUTC,
  formatDateOrdinal,
  formatTime,
} from '@/utils/formatUtils';
import { useAppSelector } from '@/store';
import { formatCents } from '@/utils/moneyUtils';
import { describeCostGivesBack } from '@apps/runway/utils/changeText';
import { readPurchaseChange } from '@apps/runway/utils/purchaseText';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  AUTO_PAY_WORDS,
  CHANGE_KIND_LABELS,
  COST_PAID_WORDS,
  MOVE_WORDS,
  PAID_HISTORY_WORDS,
} from '@apps/runway/constants';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import {
  getOpensAgainNote,
  getGoalClosedBlock,
  getTakeBackBlock,
} from '@apps/runway/hooks/useCostPaid';
import {
  useLiveCostMove,
  useUndoTransfer,
} from '@apps/runway/hooks/useUndoTransfer';
import { useChargeCandidates } from '@apps/runway/hooks/useAutoPay';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import type { DateOnly, OpenChange } from '@apps/runway/types';

interface PaymentChargeRowsProps {
  billId: string;
  dueOn: DateOnly;
  onOpenPurchase?: (purchaseId: string) => void;
  onPickCharge?: (dueOn: DateOnly) => void;
  onClose: () => void;
}

/** The charge that paid a bill's payment, as a door to it; at Link, a door to pick one when charges sit near the day. */
function PaymentChargeRows({
  billId,
  dueOn,
  onOpenPurchase,
  onPickCharge,
  onClose,
}: PaymentChargeRowsProps) {
  const mask = useMaskedText();
  const level = useAppSelector(selectLevel);
  const matched = useAppSelector(
    (state) =>
      state.runway.purchases.find(
        (purchase) =>
          purchase.billRef?.billId === billId &&
          purchase.billRef.dueOn === dueOn,
      ) ?? null,
  );
  const { payment, candidates } = useChargeCandidates(billId, dueOn);
  if (matched !== null && onOpenPurchase) {
    return (
      <ActionGroup>
        <ActionRow
          isGrouped
          hasChevron
          icon={<ReceiptText />}
          label={mask(
            AUTO_PAY_WORDS.paidByRow(
              matched.label?.trim() ||
                matched.merchant?.trim() ||
                AUTO_PAY_WORDS.noMerchant,
              formatCents(matched.amountCents),
              formatDateOrdinalUTC(matched.date),
            ),
          )}
          onClick={() => {
            onClose();
            onOpenPurchase(matched.id);
          }}
        />
      </ActionGroup>
    );
  }
  if (
    matched !== null ||
    (payment?.paid?.auto?.purchaseId ?? null) !== null ||
    level !== 'link' ||
    candidates.length === 0 ||
    !onPickCharge
  )
    return null;
  return (
    <ActionGroup>
      <ActionRow
        isGrouped
        hasChevron
        icon={<ReceiptText />}
        label={AUTO_PAY_WORDS.whichCharge}
        onClick={() => {
          onClose();
          onPickCharge(dueOn);
        }}
      />
    </ActionGroup>
  );
}

interface ChangeRowProps {
  change: OpenChange;
  /** The confirmed income day this change shaped, when there is one. */
  confirmedDayKey: string | null;
  onOpenRecord: (dayKey: string) => void;
  /** The ids of moves of money that a later entry in the log took back. */
  undoneMoveIds?: ReadonlySet<string>;
  /** The item whose history this is, so a purchase row doesn't repeat that it went there. */
  itemName?: string | null;
  /** Draws a move as a money row (its amount and what the item held after) that opens the same Take back sheet. */
  moneyRow?: Omit<ComponentProps<typeof ItemRow>, 'onOpen'> | null;
  /** Opens the charge that paid a bill's payment, from the paid mark's sheet, naming this change so its sheet can reopen on the way back. */
  onOpenPurchase?: (purchaseId: string, fromChangeId: string) => void;
  /** Opens the picker for the charge that paid a bill's payment on a day, from the paid mark's sheet. */
  onPickCharge?: (dueOn: DateOnly) => void;
  /** Opens its sheet at once: the person is coming back to it from the purchase it opened. */
  isReopened?: boolean;
  /** The person closed the sheet themselves, so it isn't reopened again. */
  onSheetClosed?: () => void;
}

/** One entry of the change log: when it was made, what it was, the day it starts from and the person's reason. */
function ChangeRow({
  change,
  confirmedDayKey,
  onOpenRecord,
  undoneMoveIds,
  itemName = null,
  moneyRow = null,
  onOpenPurchase,
  onPickCharge,
  isReopened = false,
  onSheetClosed,
}: ChangeRowProps) {
  const { confirm } = useActionModal();
  const mask = useMaskedText();
  const undoMove = useUndoTransfer();
  const toLive = useLiveCostMove();
  const move =
    change.move !== null && !change.move.isUndo ? toLive(change.move) : null;
  const isUndone = move !== null && (undoneMoveIds?.has(move.moveId) ?? false);
  const canUndo = move !== null && !isUndone;
  const words = move?.bill || move?.cost ? PAID_HISTORY_WORDS : MOVE_WORDS;
  const [isOpen, setIsOpen] = useState(isReopened);
  const closeSheet = () => {
    setIsOpen(false);
    onSheetClosed?.();
  };
  const chargeName = useAppSelector((state) => {
    const bill = move?.bill;
    if (!bill) return null;
    const charge = state.runway.purchases.find(
      (purchase) =>
        purchase.billRef?.billId === bill.billId &&
        purchase.billRef.dueOn === bill.dueOn,
    );
    return charge?.label?.trim() || charge?.merchant?.trim() || null;
  });
  const takeBackBlock = move?.cost
    ? (getTakeBackBlock(move.cost.itemId) ??
      getGoalClosedBlock(
        {
          goalId: move.cost.goalId ?? null,
          fromGoalCents: move.cost.fromGoalCents ?? 0,
        },
        move.cost.goalName ?? null,
      ))
    : null;
  const takeBack = async () => {
    if (move === null) return;
    const isConfirmed = await confirm({
      title: words.undoTitle,
      message: move.cost
        ? mask(
            [
              COST_PAID_WORDS.confirm(
                move.cost.name,
                move.cost.itemName,
                formatDateOrdinalUTC(move.cost.dueOn),
                describeCostGivesBack(
                  move.cost.itemName,
                  move.cost.amountCents,
                  move.cost.fromFreeCents,
                  move.cost.mark,
                  move.cost.goalId != null && (move.cost.fromGoalCents ?? 0) > 0
                    ? {
                        name:
                          move.cost.goalName ??
                          COST_PAID_WORDS.goalFallbackName,
                        cents: move.cost.fromGoalCents ?? 0,
                      }
                    : null,
                ),
              ),
              getOpensAgainNote(move.cost.itemId),
            ]
              .filter(Boolean)
              .join(' '),
          )
        : move.bill
          ? mask(
              PAID_HISTORY_WORDS.confirm(
                move.bill.name,
                formatDateOrdinalUTC(move.bill.dueOn),
                move.bill.fromFreeCents > 0
                  ? formatCents(move.bill.fromFreeCents)
                  : null,
              ),
            )
          : mask(`${move.undoText}.`),
      confirmText: words.undoThis,
    });
    if (isConfirmed) await undoMove(move);
  };
  const sheet = isOpen && move !== null && (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={closeSheet}
      title={
        move?.bill || move?.cost
          ? PAID_HISTORY_WORDS.title
          : MOVE_WORDS.moveTitle
      }
      actions={<ValuesEyeButton />}
    >
      <div className='space-y-4 pb-4'>
        <p className='text-sm break-words'>
          <MaskedText>{change.summary}</MaskedText>
        </p>
        {move.bill && (
          <PaymentChargeRows
            billId={move.bill.billId}
            dueOn={move.bill.dueOn}
            onOpenPurchase={
              onOpenPurchase
                ? (purchaseId) => onOpenPurchase(purchaseId, change.id)
                : undefined
            }
            onPickCharge={onPickCharge}
            onClose={closeSheet}
          />
        )}
        {takeBackBlock === null ? (
          <ActionGroup>
            <ActionRow
              isGrouped
              isDestructive
              icon={<Undo2 />}
              label={words.undoThis}
              onClick={() => {
                setIsOpen(false);
                void takeBack();
              }}
            />
          </ActionGroup>
        ) : (
          <p className='text-muted-foreground text-sm'>{mask(takeBackBlock)}</p>
        )}
      </div>
    </FormSheet>
  );
  if (moneyRow !== null) {
    return (
      <>
        <ItemRow
          {...moneyRow}
          detail={[moneyRow.detail, chargeName, change.note]
            .filter((part) => part)
            .join(' · ')}
          onOpen={canUndo ? () => setIsOpen(true) : undefined}
        />
        {sheet}
      </>
    );
  }
  const headTop = (
    <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
      {change.kind !== 'planChange' && (
        <span className='border-border bg-muted/50 text-muted-foreground inline-flex h-6 shrink-0 items-center rounded-full border px-2.5 text-xs font-medium whitespace-nowrap'>
          {CHANGE_KIND_LABELS[change.kind] ?? 'Change'}
        </span>
      )}
      <span className='text-muted-foreground text-xs'>
        {`${formatDateOrdinal(change.createdAt)}, ${formatTime(change.createdAt)}`}
      </span>
      {canUndo && (
        <ChevronRight
          className='text-muted-foreground ml-auto h-4 w-4 shrink-0'
          aria-hidden='true'
        />
      )}
    </div>
  );
  const purchase =
    change.kind === 'purchaseChange' && !change.isUnreadable
      ? readPurchaseChange(change.summary)
      : null;
  const purchaseFacts =
    purchase === null
      ? ''
      : [
          purchase.date,
          itemName !== null && purchase.action === `Sent to ${itemName}`
            ? null
            : purchase.action,
          purchase.rule === null ? null : 'By your rule',
        ]
          .filter(Boolean)
          .join(' · ');
  const headText = purchase ? (
    <div className='space-y-0.5'>
      <div className='flex items-baseline justify-between gap-3'>
        <p className='min-w-0 text-[15px] font-medium break-words'>
          {purchase.title}
        </p>
        {purchase.amount && (
          <p className='shrink-0 text-[15px] font-semibold whitespace-nowrap tabular-nums'>
            <MaskedText>{purchase.amount}</MaskedText>
          </p>
        )}
      </div>
      <p className='text-muted-foreground text-sm break-words'>
        <MaskedText>{purchaseFacts}</MaskedText>
      </p>
      {purchase.extra && (
        <p className='text-muted-foreground text-sm break-words'>
          <MaskedText>{purchase.extra}</MaskedText>
        </p>
      )}
    </div>
  ) : change.isUnreadable ? (
    <InlineNotice tone='info'>
      This entry could not be opened on this device.
    </InlineNotice>
  ) : (
    <p className='text-sm break-words'>
      <MaskedText>{change.summary}</MaskedText>
    </p>
  );
  return (
    <li className='space-y-1.5 p-3'>
      {canUndo ? (
        <Button
          type='button'
          variant='tertiary'
          className='text-foreground! h-auto w-full flex-col items-stretch! gap-1.5 rounded-none p-0! text-left font-normal whitespace-normal'
          aria-label={`${words.openMove}. ${change.summary}`}
          onClick={() => setIsOpen(true)}
        >
          {headTop}
          {headText}
        </Button>
      ) : (
        <>
          {headTop}
          {headText}
        </>
      )}
      {change.effectiveFrom !== null && (
        <p className='text-muted-foreground text-sm'>
          Covers income days from{'\u00a0'}
          {formatDateOrdinalUTC(change.effectiveFrom)}
        </p>
      )}
      {change.note && (
        <p className='text-muted-foreground text-sm break-words'>
          Reason: {change.note}
        </p>
      )}
      {isUndone && (
        <p className='text-muted-foreground text-sm'>{MOVE_WORDS.undoneRow}</p>
      )}
      {confirmedDayKey !== null && (
        <ActionChips
          actions={[
            {
              key: 'record',
              icon: <FileText className='h-4 w-4' />,
              label: 'Planned and confirmed',
              description: 'The first income day confirmed after this change',
              onClick: () => onOpenRecord(confirmedDayKey),
            },
          ]}
        />
      )}
      {sheet}
    </li>
  );
}

export default ChangeRow;
