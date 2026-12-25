import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import {
  getBillShort,
  getPaymentShortCents,
  getPaymentStanding,
} from '@apps/runway/utils/billFill';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import { useState } from 'react';
import { CreditCard } from 'lucide-react';

import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import CardForm from '@apps/runway/forms/CardForm';
import { isCardFeeBill } from '@apps/runway/engine/cardFees';
import { isTrackingLevel } from '@apps/runway/engine/level';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectIsPaused } from '@apps/runway/store/selectors/planRoomSelectors';
import { selectAllCards } from '@apps/runway/store/selectors/runwaySelectors';
import { getCardName } from '@apps/runway/utils/cardText';
import { formatDateOrdinalUTC, formatNearDayUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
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
  LATE_BILL_WORDS,
  PLAN_ROOM_WORDS,
  HOLDS_PROMPT_WORDS,
  ITEM_SHEET_R2_WORDS,
  MAKE_BILL_WORDS,
  PLAN_SELECT_WORDS,
  PRIORITY_LABELS,
  SHORT_WORDS,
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
import { useIsSelfPaying } from '@apps/runway/hooks/useSelfPaying';
import { usePaidFromAction } from '@apps/runway/hooks/usePaidFromAction';
import { usePaidWithAction } from '@apps/runway/hooks/usePaidWithAction';
import { describeRange } from '@apps/runway/utils/rangeText';
import KeptInMark from '@apps/runway/components/KeptInMark';
import { useNeedsAccountChoice } from '@apps/runway/hooks/useHoldsPrompt';
import { getRowPayments } from '@apps/runway/utils/shownPayments';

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
  /** Said in the row's one line in place of the due date. */
  detailOverride?: string | null;
  lateLine?: string | null;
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
  /** By priority's row: one line, short or else the due day. */
  isGlance?: boolean;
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
  return `Due\u00a0${date}`;
};

const useReadiness = (
  billId: string,
  payment: BillPayment | null,
  today: number,
) => {
  const lookahead = useDeferredLookahead(today, true);
  const facts = useBillFillFacts(today, lookahead);
  if (payment === null || !facts.isReady) return { lead: null, short: null };
  const standing = getPaymentStanding(billId, payment, facts);
  const next = (facts.payments[billId] ?? []).find(
    (entry) => entry.dueOn >= today,
  );
  // A row for one later day speaks for that day's payment alone.
  if (next?.dueOn !== payment.dueOn) {
    return {
      ...describeBillReadiness(standing.payment, {
        coveredCents: standing.cover?.coveredCents ?? 0,
        shortCents: getPaymentShortCents(billId, payment, facts),
      }),
      short: null,
    };
  }
  const short = getBillShort(billId, facts);
  if (short && short.dueOn !== payment.dueOn) {
    return {
      short,
      lead: {
        text: BILL_WORDS.shortForLead(
          formatCentsShort(short.cents),
          formatDateOrdinalUTC(short.dueOn),
        ),
        isOver: true,
      },
    };
  }
  return {
    ...describeBillReadiness(standing.payment, {
      coveredCents: standing.cover?.coveredCents ?? 0,
      shortCents: short?.cents ?? 0,
    }),
    short,
  };
};

/** A bill in the plan: its name, when it is next due and its amount; it opens the bill's sheet. */
function BillRow({
  bill,
  payment,
  planStance,
  today,
  startsOn = null,
  comingLine = null,
  detailOverride = null,
  lateLine = null,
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
  isGlance = false,
}: BillRowProps) {
  const isChoiceAsked = useNeedsAccountChoice(itemId ?? '');
  const isMarked = hasKeptInMark && isChoiceAsked;
  const stance = effectiveStance(planStance, bill.stanceOverride);
  const cents = pick(stance, bill.amount, 'expense');
  const isPaused = useAppSelector((state) =>
    selectIsPaused(state, itemId ?? '', today),
  );
  const facts = useBillFillFacts(today, null);
  const versions = useAppSelector((state) => state.runway.versions);
  const { owed, shown: shownPayment } = getRowPayments(
    billId ?? itemId ?? '',
    payment,
    isPaused,
    facts,
    versions,
  );
  const paymentCents =
    shownPayment && !shownPayment.paid ? shownPayment.totalCents : cents;
  const monthly =
    figureKind === 'monthly'
      ? describeBillMonthly(
          { lowCents: paymentCents, highCents: paymentCents },
          bill.timing.schedule,
        )
      : null;
  const amount = monthly?.figure ?? formatCentsShort(paymentCents);
  const isUndated = isUndatedBill(bill);
  const emoji = useItemEmoji(bill.emoji, bill.groupId);
  const getStateLine = () => {
    if (isPaused && owed === null) return PLAN_ROOM_WORDS.pausedRow;
    if (owed && owed.dueOn < today)
      return LATE_BILL_WORDS.rowShort(
        1,
        formatDateOrdinalUTC(owed.dueOn),
        null,
      );
    return getDueLine(
      shownPayment,
      bill.timing.schedule,
      isUndated,
      today,
      startsOn,
    );
  };
  const stateLine = getStateLine();
  const isSelfPaying = useIsSelfPaying(
    itemId ?? '',
    shownPayment?.dueOn ?? null,
    today,
  );
  const { isHidden } = useValuesHidden();
  const readiness = useReadiness(billId ?? itemId ?? '', shownPayment, today);
  const isNotStarted = startsOn !== null && startsOn > today;
  // While amounts are hidden a short bill is drawn exactly as a healthy one.
  const shownLate = isHidden ? null : lateLine;
  const detailLead =
    isHidden ||
    isUndated ||
    detailOverride !== null ||
    (isNotStarted && !readiness.lead?.isOver)
      ? null
      : readiness.lead;
  const payer =
    !isSelfPaying || isCardFeeBill(bill) ? null : AUTO_PAY_WORDS.payerBank;
  const figureWord = monthly
    ? isGlance
      ? null
      : BILL_WORDS.aMonth
    : figureKind === 'monthly' && bill.timing.schedule.kind === 'once'
      ? BILL_WORDS.once
      : null;
  const baseLine = monthly
    ? joinPaymentAndState(monthly.payment, stateLine)
    : stateLine;
  const dueLine = comingLine ? `${baseLine}\u00a0· ${comingLine}` : baseLine;
  const fullLine =
    detailOverride ??
    shownLate ??
    (payer === null ? dueLine : AUTO_PAY_WORDS.dueLinePayer(dueLine, payer));
  const shortLine =
    shownLate ??
    (readiness.short && !isHidden
      ? SHORT_WORDS.rowShort(
          formatCentsShort(readiness.short.cents),
          formatDateOrdinalUTC(readiness.short.dueOn),
        )
      : null);
  const shownLine = isGlance ? (shortLine ?? stateLine) : fullLine;
  const shownLead = isGlance || shownLate !== null ? null : detailLead;

  return (
    <ItemRow
      logoItemId={billId ?? itemId}
      name={bill.name}
      nameMark={isMarked && <KeptInMark />}
      emoji={emoji}
      detail={shownLine}
      isDetailWarning={
        isGlance
          ? isUndated || shortLine !== null
          : (detailOverride === null && (isUndated || shownLate !== null)) ||
            shownLead?.isOver === true
      }
      isDetailInked={isGlance}
      detailLead={shownLead}
      figure={amount}
      figureWord={figureWord}
      ariaLabel={`${bill.name}, ${amount}${figureWord ? ` ${figureWord}` : ''}. ${shownLead ? `${shownLead.text}. ` : ''}${shownLine}. ${isMarked ? `${HOLDS_PROMPT_WORDS.unchosenMark}. ` : ''}Open`}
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
  const isPaused = useAppSelector((state) =>
    selectIsPaused(state, billId, today),
  );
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
  const stance = effectiveStance(planStance, bill.stanceOverride);
  const amount = formatCentsShort(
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
    return isPaused ? null : 'No payment left';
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
  const getFigureLabel = () => {
    if (!payment) return 'Each payment';
    if (payment.paid) return 'Next payment';
    if (payment.dueOn < today) return ITEM_SHEET_R2_WORDS.latePayment;
    return isSavingUp ? BILL_WORDS.savingUpFor : 'Next payment';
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
      figureLabel={getFigureLabel()}
      isNextPayment={payment !== null && payment !== undefined}
      figure={amount}
      fact={fact}
      factPriority={bill.priority}
      secondFact={
        isSelfPaying && !hasChargedToRow ? AUTO_PAY_WORDS.paysItselfLine : null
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
