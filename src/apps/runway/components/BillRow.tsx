import { useState } from 'react';
import { CreditCard } from 'lucide-react';

import { useAppSelector } from '@/store';
import CardForm from '@apps/runway/forms/CardForm';
import { isCardFeeBill } from '@apps/runway/engine/cardFees';
import { isTrackingLevel } from '@apps/runway/engine/level';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectBillCover } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectAllCards } from '@apps/runway/store/selectors/runwaySelectors';
import { getCardName } from '@apps/runway/utils/cardText';
import { formatDateOrdinalUTC, formatNearDayUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import ItemRow, { type ItemRowReorder } from '@apps/runway/components/ItemRow';
import { useItemEmoji } from '@apps/runway/hooks/useItemEmoji';
import ItemSheet, {
  type ItemSheetProps,
} from '@apps/runway/components/ItemSheet';
import BillPaidFromNotice from '@apps/runway/components/BillPaidFromNotice';
import {
  AUTO_PAY_WORDS,
  BILL_WORDS,
  CARD_FEE_WORDS,
  GROUP_WORDS,
  MAKE_BILL_WORDS,
  ITEM_SHEET_R2_WORDS,
  PLAN_SELECT_WORDS,
  PRIORITY_LABELS,
  HOLDS_PROMPT_WORDS,
} from '@apps/runway/constants';
import type { BillPayment } from '@apps/runway/engine/demands';
import { effectiveStance, pick } from '@apps/runway/engine/stance';
import type { BillSealed, Schedule, Stance } from '@apps/runway/types';
import {
  describeBillMonthly,
  describeBillReadiness,
  describeBillRepeat,
  describeDueDay,
  isSavingUpBill,
  isUndatedBill,
  joinPaymentAndState,
} from '@apps/runway/utils/billText';
import { selectAllHorizonItems } from '@apps/runway/store/selectors/runwaySelectors';
import { useBillCardName } from '@apps/runway/hooks/paidAmountPayment';
import { useIsSelfPaying } from '@apps/runway/hooks/useSelfPaying';
import { usePaidFromAction } from '@apps/runway/hooks/usePaidFromAction';
import { usePaidWithAction } from '@apps/runway/hooks/usePaidWithAction';
import { describeRange } from '@apps/runway/utils/rangeText';
import KeptInMark from '@apps/runway/components/KeptInMark';
import { useNeedsAccountChoice } from '@apps/runway/hooks/useHoldsPrompt';

interface BillRowProps {
  /** On Plan's own list: a dot after the name while no account is chosen for its money. */
  hasKeptInMark?: boolean;
  bill: BillSealed;
  /** The next payment and what each income day sets aside for it; null once the bill has no payment left. */
  payment: BillPayment | null;
  planStance: Stance;
  today: number;
  /** The day the bill begins; a day after today leads its line with when it starts. */
  startsOn?: number | null;
  /** The bill's next planned change in the sheet's words ("$1,250 → $1,300 from Feb 1st, 2027"), said after its due line. */
  comingLine?: string | null;
  /** A one-time bill in a group: the group's monthly total leaves it out, and its row says so. */
  isOutsideTotal?: boolean;
  /** Said in the row's one line in place of the due date. */
  detailOverride?: string | null;
  /** Which figure leads: what it comes to a month, or the payment. */
  figureKind?: 'monthly' | 'payment';
  reorder?: ItemRowReorder;
  isHighlighted?: boolean;
  isFaded?: boolean;
  itemId?: string;
  /** The bill's id for its per-bill readings where the row carries no `itemId` (a list that names one bill on several days). */
  billId?: string;
  onOpen?: () => void;
  /** While picking several: the row's tap ticks it and the chevron still opens the bill. */
  select?: { checked: boolean; onChange: (checked: boolean) => void };
  /** Press and hold (right-click on a computer): starts picking several with this bill ticked. */
  onHold?: () => void;
}

interface BillSheetProps {
  billId: string;
  bill: BillSealed;
  payment: BillPayment | null;
  planStance: Stance;
  today: number;
  startsAtStep?: string;
  presetEventId?: string;
  /** An action that opens first for a change that belongs to an income day. */
  dayAction?: ItemSheetProps['dayAction'];
  /** Draws a Back chip when the sheet was opened over another one. */
  onBack?: () => void;
  /** The income day the sheet was opened over. */
  fromDayKey?: string;
  onClose: () => void;
}

const getDueLine = (
  payment: BillPayment | null,
  schedule: Schedule,
  isUndated: boolean,
  today: number,
  isSavingUp: boolean,
  startsOn: number | null,
) => {
  if (isUndated) return BILL_WORDS.needsDueDate;
  if (startsOn !== null && startsOn > today)
    return BILL_WORDS.startsOn(
      formatNearDayUTC(startsOn, today, formatDateOrdinalUTC),
    );
  if (!payment) return 'No payment left';
  const date = describeDueDay(schedule, payment.dueOn, today);
  if (payment.paid)
    return `Paid · due\u00a0${describeDueDay(null, payment.dueOn, today)}`;
  if (payment.payOn !== payment.dueOn) {
    const payDate = describeDueDay(null, payment.payOn, today);
    return BILL_WORDS.payOnLine(payDate, date);
  }
  return isSavingUp
    ? `${BILL_WORDS.savingUp} · due\u00a0${date}`
    : `Due\u00a0${date}`;
};

const useReadiness = (billId: string, payment: BillPayment | null) => {
  const cover = useAppSelector((state) =>
    payment === null
      ? null
      : (selectBillCover(state)?.payments.find(
          (entry) => entry.billId === billId && entry.dueOn === payment.dueOn,
        ) ?? null),
  );
  return payment === null
    ? { lead: null, line: null }
    : describeBillReadiness(payment, cover);
};

/** A bill in the plan: its name, when it is next due and its amount; it opens the bill's sheet. */
function BillRow({
  bill,
  payment,
  planStance,
  today,
  startsOn = null,
  comingLine = null,
  isOutsideTotal = false,
  detailOverride = null,
  figureKind = 'monthly',
  reorder,
  isHighlighted = false,
  isFaded = false,
  onOpen,
  itemId,
  billId,
  select,
  onHold,
  hasKeptInMark = false,
}: BillRowProps) {
  const isChoiceAsked = useNeedsAccountChoice(itemId ?? '');
  const isMarked = hasKeptInMark && isChoiceAsked;
  const stance = effectiveStance(planStance, bill.stanceOverride);
  const cents = pick(stance, bill.amount, 'expense');
  const paymentCents = payment && !payment.paid ? payment.totalCents : cents;
  const monthly =
    figureKind === 'monthly'
      ? describeBillMonthly(
          { lowCents: paymentCents, highCents: paymentCents },
          bill.timing.schedule,
        )
      : null;
  const amount = monthly?.figure ?? formatCents(paymentCents);
  const isUndated = isUndatedBill(bill);
  const isSavingUp = isSavingUpBill(bill.timing.schedule, bill.fundedBy);
  const emoji = useItemEmoji(bill.emoji, bill.groupId);
  const stateLine = getDueLine(
    payment,
    bill.timing.schedule,
    isUndated,
    today,
    isSavingUp && monthly === null,
    startsOn,
  );
  const isSelfPaying = useIsSelfPaying(
    itemId ?? '',
    payment?.dueOn ?? null,
    today,
  );
  const payerCard = useBillCardName(itemId ?? '', payment?.dueOn ?? null);
  const readiness = useReadiness(billId ?? itemId ?? '', payment);
  const detailLead =
    isUndated ||
    detailOverride !== null ||
    (startsOn !== null && startsOn > today)
      ? null
      : readiness.lead;
  const payer =
    !isSelfPaying || isCardFeeBill(bill)
      ? null
      : payerCard === null
        ? AUTO_PAY_WORDS.payerBank
        : AUTO_PAY_WORDS.payerCard(payerCard);
  const figureWord = monthly
    ? BILL_WORDS.aMonth
    : figureKind === 'monthly' && bill.timing.schedule.kind === 'once'
      ? BILL_WORDS.once
      : null;
  const baseLine = isOutsideTotal
    ? `${stateLine} · ${GROUP_WORDS.oneTimeNote}`
    : monthly
      ? joinPaymentAndState(monthly.payment, stateLine)
      : stateLine;
  const dueLine = comingLine ? `${baseLine}\u00a0· ${comingLine}` : baseLine;
  const shownLine =
    detailOverride ??
    (payer === null ? dueLine : AUTO_PAY_WORDS.dueLinePayer(dueLine, payer));

  return (
    <ItemRow
      logoItemId={billId ?? itemId}
      name={bill.name}
      nameMark={isMarked && <KeptInMark />}
      emoji={emoji}
      detail={shownLine}
      isDetailWarning={isUndated && detailOverride === null}
      detailLead={detailLead}
      figure={amount}
      figureWord={figureWord}
      ariaLabel={`${bill.name}, ${amount}${figureWord ? ` ${figureWord}` : ''}. ${detailLead ? `${detailLead.text}. ` : ''}${shownLine}. ${isMarked ? `${HOLDS_PROMPT_WORDS.unchosenMark}. ` : ''}Open`}
      onOpen={reorder ? undefined : onOpen}
      reorder={reorder}
      isHighlighted={isHighlighted}
      isFaded={isFaded}
      itemId={itemId}
      tick={
        select && !reorder
          ? { ...select, label: PLAN_SELECT_WORDS.tick(bill.name) }
          : undefined
      }
      onLongPress={reorder ? undefined : onHold}
    />
  );
}

/** A bill's sheet, drawn by the screen so it stays open when the bill's row moves to another group. */
export function BillSheet({
  billId,
  bill,
  payment,
  planStance,
  today,
  startsAtStep,
  presetEventId,
  dayAction,
  onBack,
  fromDayKey,
  onClose,
}: BillSheetProps) {
  const [pickedStep, setPickedStep] = useState<string | null>(null);
  const [isCardOpen, setIsCardOpen] = useState(false);
  const isFeeBill = isCardFeeBill(bill);
  const level = useAppSelector(selectLevel);
  const cards = useAppSelector(selectAllCards);
  const feeCard = isFeeBill
    ? (cards.find(
        (card) => card.id === bill.cardFeeOf && card.archivedAt === null,
      ) ?? null)
    : null;
  const paidFromAction = usePaidFromAction(billId, today);
  const paidWithAction = usePaidWithAction(billId, today);
  const horizonItems = useAppSelector((state) =>
    selectAllHorizonItems(state, today),
  );
  const madeFrom = horizonItems.flatMap(({ version }) =>
    version.payload.costs
      .filter((cost) => cost.becameBillId === billId)
      .map((cost) => ({ item: version.payload.name, cost: cost.name })),
  )[0];
  const isSelfPaying = useIsSelfPaying(billId, payment?.dueOn ?? null, today);
  const readiness = useReadiness(billId, payment);
  const stance = effectiveStance(planStance, bill.stanceOverride);
  const amount = formatCents(
    payment && !payment.paid
      ? payment.totalCents
      : pick(stance, bill.amount, 'expense'),
  );
  const { schedule } = bill.timing;
  const isUndated = schedule.anchor === null;
  const isSavingUp = isSavingUpBill(schedule, bill.fundedBy);
  const repeat = schedule.kind === 'once' ? null : describeBillRepeat(schedule);
  const getDueFact = () => {
    if (isUndated) return null;
    if (payment?.paid)
      return payment.paid.paidOn < payment.payOn
        ? `paid ahead\u00a0${formatDateOrdinalUTC(payment.paid.paidOn)}`
        : `paid\u00a0${formatNearDayUTC(payment.paid.paidOn, today, formatDateOrdinalUTC)}`;
    if (payment)
      return `due\u00a0${describeDueDay(schedule, payment.dueOn, today)}`;
    return 'No payment left';
  };
  const getPayOnFact = () => {
    if (
      isUndated ||
      !payment ||
      payment.paid ||
      payment.payOn === payment.dueOn
    )
      return null;
    return BILL_WORDS.payOnFact(describeDueDay(null, payment.payOn, today));
  };
  const fact = [
    PRIORITY_LABELS[bill.priority],
    [repeat, getDueFact()].filter(Boolean).join(', '),
    getPayOnFact(),
  ]
    .filter(Boolean)
    .join(' · ');
  const hasChargedToRow =
    !isFeeBill && paidWithAction !== undefined && paidWithAction !== null;
  const chargedTo =
    paidWithAction && isSelfPaying
      ? {
          ...paidWithAction,
          subtitle: `${paidWithAction.subtitle} · ${AUTO_PAY_WORDS.paysItselfLine}`,
        }
      : paidWithAction;
  const rangeText = describeRange(
    bill.amount,
    stance,
    'expense',
    Boolean(bill.stanceOverride),
  );

  if (isCardOpen && feeCard !== null) {
    return (
      <CardForm
        isOpen
        editing={feeCard}
        onClose={onClose}
        onCancel={() => setIsCardOpen(false)}
      />
    );
  }

  return (
    <ItemSheet
      itemId={billId}
      kind='bill'
      today={today}
      figureLabel={
        payment && !payment.paid && isSavingUp
          ? BILL_WORDS.savingUpFor
          : payment
            ? 'Next payment'
            : 'Each payment'
      }
      figure={amount}
      fact={fact}
      secondFact={
        [
          readiness.line,
          isSelfPaying && !hasChargedToRow
            ? AUTO_PAY_WORDS.paysItselfLine
            : null,
        ]
          .filter(Boolean)
          .join(' · ') || null
      }
      help={rangeText}
      quickChange={
        isFeeBill
          ? {
              label: ITEM_SHEET_R2_WORDS.change,
              subtitle: CARD_FEE_WORDS.billChangeSub,
              step: 'priority',
            }
          : isUndated
            ? { label: ITEM_SHEET_R2_WORDS.setDueDate, step: 'due' }
            : {
                label: ITEM_SHEET_R2_WORDS.change,
                subtitle: ITEM_SHEET_R2_WORDS.changeBillSub,
                step: 'amount',
              }
      }
      maxAction={paidFromAction}
      payAction={isFeeBill ? undefined : chargedTo}
      linkAction={
        feeCard !== null && isTrackingLevel(level)
          ? {
              label: CARD_FEE_WORDS.billCardRow,
              subtitle: CARD_FEE_WORDS.billCardRowSub(
                getCardName(feeCard, cards),
              ),
              icon: <CreditCard />,
              onOpen: () => setIsCardOpen(true),
            }
          : undefined
      }
      dayAction={dayAction}
      onBack={onBack}
      fromDayKey={fromDayKey}
      key={pickedStep ?? 'sheet'}
      startsAtStep={pickedStep ?? startsAtStep}
      presetEventId={presetEventId}
      extra={
        <>
          {madeFrom && (
            <p className='text-muted-foreground text-sm'>
              {MAKE_BILL_WORDS.madeFrom(madeFrom.item, madeFrom.cost)}
            </p>
          )}
          <BillPaidFromNotice
            billId={billId}
            bill={bill}
            payment={payment}
            today={today}
            onPickAnother={() => setPickedStep('funding')}
          />
        </>
      }
      payment={payment}
      onClose={onClose}
    />
  );
}

export default BillRow;
