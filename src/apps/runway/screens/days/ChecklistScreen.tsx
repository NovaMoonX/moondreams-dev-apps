import { describePaidEffect } from '@apps/runway/utils/billFill';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { ChevronDown, Landmark, Signpost, Wallet } from 'lucide-react';
import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import AppCheckbox from '@/components/AppCheckbox';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { getErrorMessage } from '@/utils/errorUtils';

import HelpTip from '@/components/HelpTip';
import SectionDivider from '@/components/SectionDivider';
import { useRowCover } from '@apps/runway/components/PayCover';
import TickMark from '@/components/TickMark';
import { useAuth } from '@/hooks/useAuth';
import { useNow } from '@/hooks/useNow';
import { store, useAppSelector } from '@/store';
import { useRecordedEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import { formatDateOrdinalUTC, formatNearDayUTC } from '@/utils/formatUtils';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import ChecklistGroup from '@/components/ChecklistGroup';
import FoldedSection from '@/components/FoldedSection';
import SensitiveValue from '@/components/SensitiveValue';
import ItemRow from '@apps/runway/components/ItemRow';
import ItemSheet from '@apps/runway/components/ItemSheet';
import MoveRow from '@apps/runway/components/MoveRow';
import MainAccountSheet from '@apps/runway/components/MainAccountSheet';
import HorizonSheet from '@apps/runway/screens/plan/HorizonSheet';
import PaidAmountSheet from '@apps/runway/components/PaidAmountSheet';
import {
  toBillAmountPayment,
  useBillCardName,
} from '@apps/runway/hooks/paidAmountPayment';
import {
  AUTO_PAY_WORDS,
  BILL_WORDS,
  CHECKLIST_R3_WORDS,
  CHECKLIST_WORDS,
  CARD_WORDS,
  ACCOUNT_MOVE_WORDS,
  COST_PAID_WORDS,
  DUE_WORDS,
  HORIZON_WORDS,
  ITEM_SHEET_R2_WORDS,
  LATE_BILL_WORDS,
  NEEDS_LOOK_WORDS,
  PAID_AMOUNT_WORDS,
  PAYDAY_WORDS,
  SEE_ITEM_WORDS,
} from '@apps/runway/constants';
import { SeenItemSheet } from '@apps/runway/components/DraftLine';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getLineTitle } from '@apps/runway/engine/differences';
import type { CostPayment } from '@apps/runway/engine/horizon';
import type { PayStays } from '@apps/runway/engine/payTransfers';
import { useCostPaid } from '@apps/runway/hooks/useCostPaid';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  markBillsPaid,
  PartlyMarkedError,
  setLinesDone,
  type DayTickLines,
  undoBillsPaid,
} from '@apps/runway/store/actions/moveActions';
import {
  selectAccountMoves,
  selectPayTransfers,
  selectDayMoveState,
} from '@apps/runway/store/selectors/moveSelectors';
import { toTickRef, toLeftTransfer } from '@apps/runway/engine/payTransfers';
import {
  selectAccounts,
  selectEffectiveSplit,
  selectOpenDay,
  selectOpenRoutes,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import { useRecordedEmoji } from '@apps/runway/hooks/useItemEmoji';
import {
  getPaydaySteps,
  omitCardedItems,
  omitCardedRows,
  type CardedPayment,
  isQuietBillRow,
  getRowShortCents,
  isEveryBillSettled,
  isBillRowLate,
  isBillRowSettled,
  isPartFunded,
  getRowAmountCents,
  getRestSplit,
  isRestSaid,
} from '@apps/runway/utils/paydaySteps';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import type { BillPayment } from '@apps/runway/engine/demands';
import type {
  Cents,
  HorizonCost,
  HorizonSealed,
  RecordLine,
} from '@apps/runway/types';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { usePaydayContext } from '@apps/runway/hooks/useComingUp';
import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import {
  getOldestLate,
  getPaymentShortCents,
  isLeftForOlder,
} from '@apps/runway/utils/billFill';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { needsPaidAmount, useBillPaid } from '@apps/runway/hooks/useBillPaid';
import { readHandMark, readPaidEffect } from '@apps/runway/utils/paidPreview';
import { getBillCardName, getCardName } from '@apps/runway/utils/cardText';
import { isTrackingLevel } from '@apps/runway/engine/level';
import {
  toHopView,
  toMoveNotes,
  toNoteView,
} from '@apps/runway/utils/moveText';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import { getAccountMoveName } from '@apps/runway/utils/accountText';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { isAnythingLate } from '@apps/runway/utils/lookaheadText';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import {
  getLateBillSplit,
  getLateDueOns,
  getNextUnpaidDueOn,
} from '@apps/runway/utils/lateBill';
import { type ListedDay } from '@apps/runway/engine/depositDays';

interface ChecklistBillRowProps {
  line: RecordLine;
  payment: BillPayment | null;
  today: number;
  isDone: boolean;
  /** The app pays it on its due day, so there is nothing to tick. */
  isAuto: boolean;
  /** Its money is set aside but it isn't due yet, so a tick would read as paying it now. */
  isAhead: boolean;
  /** Due before the next pay with its money not all set aside. */
  shortCents?: Cents;
  isWaiting?: boolean;
  hasFreeToSpend?: boolean;
  dayKey: string;
  onDone: (isDone: boolean) => void;
}

/** A bill the day set money aside for: tapping it records it paid (an Undo toast takes it back), and its chevron opens the bill. */
function ChecklistBillRow({
  line,
  payment,
  today,
  isDone,
  isAuto,
  isAhead,
  shortCents = 0,
  isWaiting = false,
  hasFreeToSpend = false,
  dayKey,
  onDone,
}: ChecklistBillRowProps) {
  const { isHidden } = useValuesHidden();
  const [isOpen, setIsOpen] = useState(false);
  const [isSeeingItem, setIsSeeingItem] = useState(false);
  const { addToast } = useToast();
  const maskText = useMaskedText();
  const paid = useBillPaid({
    billId: line.itemId,
    billName: getLineTitle(line),
    payment,
    onMarked: () => onDone(true),
    onUndone: () => onDone(false),
    isQuick: true,
  });
  const lookahead = useDeferredLookahead(today, true);
  const billFacts = useBillFillFacts(today, lookahead);
  const oldestLate = getOldestLate(line.itemId, billFacts);
  // Ticking would take a later payment than the one that is owed first.
  const hasEarlierLate =
    payment !== null && oldestLate !== null && oldestLate.dueOn < payment.dueOn;
  const latest = useRef(paid);
  useEffect(() => {
    latest.current = paid;
  });
  const [pending, setPending] = useState<boolean | null>(null);
  const isAskingAmount =
    payment !== null && payment.paid === null && needsPaidAmount(payment);
  const setAside =
    payment === null
      ? null
      : isAskingAmount
        ? PAID_AMOUNT_WORDS.rowHint
        : (getChecklistProgress(payment) ?? BILL_WORDS.readyToPay);
  const getRestWords = (due: BillPayment) => {
    const rest = getRestSplit(
      due,
      getPaymentShortCents(line.itemId, due, billFacts),
    );
    const words = setAside ?? '';
    if (rest.shortCents === 0) return CHECKLIST_WORDS.restFromFree(words);
    if (isHidden) return `${words}, ${NEEDS_LOOK_WORDS.short}`;
    const short = formatCents(rest.shortCents);
    return rest.freeCents === 0
      ? CHECKLIST_WORDS.restShort(words, short)
      : CHECKLIST_WORDS.restSplit(words, formatCents(rest.freeCents), short);
  };
  const getProgress = () => {
    if (payment === null || isAskingAmount) return setAside;
    const isPartly =
      payment.fundedCents > 0 && payment.fundedCents < payment.totalCents;
    if (payment.paid === null && isPartly && !isAskingAmount)
      return [
        hasFreeToSpend && isRestSaid(line.itemId, payment, billFacts)
          ? getRestWords(payment)
          : setAside,
        getDueText(payment.dueOn, today),
      ].join(' · ');
    const due = payment.paid === null ? getDueWord(payment.dueOn, today) : null;
    return due === null ? setAside : `${setAside} · ${due}`;
  };
  const progress = getProgress();
  const getOwnDetail = () => {
    if (shortCents > 0 && payment) {
      if (isHidden) return NEEDS_LOOK_WORDS.short;
      const date = formatDateOrdinalUTC(payment.dueOn);
      const amount = formatCentsShort(shortCents);
      return payment.dueOn < today
        ? LATE_BILL_WORDS.rowShort(1, date, amount)
        : CHECKLIST_WORDS.shortFor(amount, date);
    }
    if (isWaiting && payment && payment.fundedCents <= 0)
      return `${BILL_WORDS.waiting} · ${getDueText(payment.dueOn, today)}`;
    if (isWaiting) return progress ?? BILL_WORDS.waiting;
    if (isAuto) return AUTO_PAY_WORDS.paysItselfLine;
    if (isAhead && payment && payment.paid === null)
      return CHECKLIST_WORDS.setAsideDue(
        formatNearDayUTC(payment.dueOn, today, formatDateOrdinalUTC),
      );
    return progress;
  };
  const getLateWords = (oldest: BillPayment) => {
    const split = getLateBillSplit(
      line.itemId,
      billFacts,
      getLateDueOns(lookahead, line.itemId, today),
      getNextUnpaidDueOn(billFacts.payments[line.itemId] ?? [], today),
    );
    return LATE_BILL_WORDS.rowShort(
      split?.count ?? 1,
      formatDateOrdinalUTC(split?.firstDueOn ?? oldest.dueOn),
      isHidden || !split || split.shortCents <= 0
        ? null
        : formatCentsShort(split.shortCents),
    );
  };
  const cover = useRowCover(
    line.itemId,
    payment?.dueOn ?? null,
    payment?.totalCents ?? null,
  );
  const getDetail = () =>
    [
      hasEarlierLate && oldestLate !== null
        ? getLateWords(oldestLate)
        : getOwnDetail(),
      cover,
    ]
      .filter(Boolean)
      .join(' · ') || null;
  const isUnticked = isAuto || isAhead || isWaiting || shortCents > 0;
  const dayAmount = formatCents(line.cents);
  const amount = formatCents(
    getRowAmountCents({
      row: { line, payment, isAuto, isAhead, isWaiting },
      lateCents:
        hasEarlierLate && oldestLate !== null ? oldestLate.totalCents : null,
      today,
    }),
  );
  const settled = payment ? paid.isPaid : isDone;
  const isChecked = pending ?? settled;

  const [isAsking, setIsAsking] = useState(false);
  const emoji = useRecordedEmoji(line.emoji, line.itemId);
  const sheetCardName = useBillCardName(line.itemId, payment?.dueOn ?? null);

  /** Resolves true once the tick is written; a bill that varies first asks what it came to. */
  const toggle = async (next: boolean, amountCents?: Cents) => {
    if (!payment) {
      onDone(next);
      return true;
    }
    if (!paid.isReady || paid.isBusy || next === paid.isPaid) return false;
    if (next && hasEarlierLate) {
      setIsOpen(true);
      return false;
    }
    if (next && amountCents === undefined && paid.needsAmount) {
      setIsAsking(true);
      return false;
    }
    const paidCents = payment.paid?.amountCents;
    setPending(next);
    const marked = next ? await paid.markWritten(amountCents) : null;
    const isWritten = next ? marked !== null : await paid.undo();
    setPending(null);
    if (!isWritten) return false;
    const effectText = marked
      ? describePaidEffect(marked.effect, formatCentsShort, {
          isDone: true,
          isHidden,
        }).join(', and ')
      : '';
    const state = store.getState();
    const cardName = isTrackingLevel(selectLevel(state))
      ? getBillCardName(
          state.runway.versions,
          state.runway.cards,
          line.itemId,
          payment.dueOn,
        )
      : null;
    const getTitle = () => {
      const name = getLineTitle(line);
      if (!next) return ITEM_SHEET_R2_WORDS.unmarkedPaid(name);
      const date = formatDateOrdinalUTC(payment.dueOn);
      if (cardName === null)
        return marked?.isNamed
          ? ITEM_SHEET_R2_WORDS.paymentPaid(name, date)
          : ITEM_SHEET_R2_WORDS.markedPaid(name);
      return marked?.isNamed
        ? ITEM_SHEET_R2_WORDS.paymentPaidWith(name, date, cardName)
        : CARD_WORDS.markedPaidWith(name, cardName);
    };
    addToast({
      title: getTitle(),
      description: maskText(effectText) || undefined,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: ITEM_SHEET_R2_WORDS.undo,
        onClick: () =>
          void (next ? latest.current.undo() : latest.current.mark(paidCents)),
      },
    });
    return true;
  };

  return (
    <>
      <ItemRow
        name={getLineTitle(line)}
        detail={getDetail()}
        isDetailWarning={shortCents > 0 && !isHidden}
        isDetailInked
        figure={amount}
        slot={
          isUnticked ? (
            <span
              className='grid size-5 shrink-0 place-items-center text-lg leading-none'
              aria-hidden='true'
            >
              {emoji ?? Array.from(getLineTitle(line).trim())[0]?.toUpperCase()}
            </span>
          ) : undefined
        }
        ariaLabel={`${getLineTitle(line)}, ${amount}`}
        tick={
          isUnticked
            ? undefined
            : { checked: isChecked, onChange: (next) => void toggle(next) }
        }
        onOpen={payment ? () => setIsOpen(true) : undefined}
      />
      {isOpen && payment && isSeeingItem && (
        <SeenItemSheet
          itemId={line.itemId}
          kind='bill'
          today={today}
          fromDayKey={dayKey}
          payment={payment}
          onBack={() => setIsSeeingItem(false)}
          onClose={() => {
            setIsSeeingItem(false);
            setIsOpen(false);
          }}
        />
      )}
      {isOpen && payment && !isSeeingItem && (
        <ItemSheet
          itemId={line.itemId}
          kind='bill'
          today={today}
          figureLabel='From this day'
          figure={dayAmount}
          fact={[
            `Due\u00a0${formatNearDayUTC(payment.dueOn, today, formatDateOrdinalUTC)}`,
            setAside,
          ]
            .filter(Boolean)
            .join(' · ')}
          payment={payment}
          canChange={false}
          seeAction={{
            label: SEE_ITEM_WORDS.label(getLineTitle(line)),
            subtitle: SEE_ITEM_WORDS.sub,
            onOpen: () => setIsSeeingItem(true),
          }}
          onMarked={() => onDone(true)}
          onUndone={() => onDone(false)}
          onClose={() => setIsOpen(false)}
        />
      )}
      {isAsking && payment && (
        <PaidAmountSheet
          payment={toBillAmountPayment(
            getLineTitle(line),
            payment,
            sheetCardName,
            paid.getEffect,
          )}
          onMark={(cents) => toggle(true, cents)}
          onClose={() => setIsAsking(false)}
        />
      )}
    </>
  );
}

interface ChecklistCostRowProps {
  line: RecordLine;
  horizon: HorizonSealed;
  cost: HorizonCost;
  payment: CostPayment;
  today: number;
  /** Its money is set aside but it isn't due yet, so a tick would read as paying it now. */
  isAhead: boolean;
}

/** A Horizon cost the day set money aside for, named with its event: tapping it records it paid out of the event's money (an Undo toast takes it back), and its chevron opens the event. */
function ChecklistCostRow({
  line,
  horizon,
  cost,
  payment,
  today,
  isAhead,
}: ChecklistCostRowProps) {
  const stance = useAppSelector(selectStance);
  const isTrack = useAppSelector((state) =>
    isTrackingLevel(selectLevel(state)),
  );
  const [isOpen, setIsOpen] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [pending, setPending] = useState<boolean | null>(null);
  const paid = useCostPaid({
    itemId: line.itemId,
    itemName: horizon.name,
    cost,
    payment,
  });
  const name = HORIZON_WORDS.costLineName(cost.name, horizon.name);
  const amount = paid.needsAmount
    ? DUE_WORDS.upTo(formatCents(payment.totalCents))
    : formatCents(payment.totalCents);
  const getProgress = () => {
    if (payment.paid)
      return COST_PAID_WORDS.paidHead(
        formatDateOrdinalUTC(payment.paid.paidOn),
      );
    if (isAhead && !payment.paid)
      return CHECKLIST_WORDS.setAsideDue(
        formatNearDayUTC(payment.dueOn, today, formatDateOrdinalUTC),
      );
    if (paid.needsAmount) return COST_PAID_WORDS.rowHint;
    if (line.cents >= payment.totalCents) return BILL_WORDS.readyToPay;
    return `${formatCentsShort(line.cents)} of ${formatCentsShort(payment.totalCents)} set aside · ${getDueText(payment.dueOn, today)}`;
  };
  const amountPayment = isAsking ? paid.toAmountPayment() : null;

  const toggle = async (next: boolean) => {
    if (!paid.isReady || paid.isBusy || next === paid.isPaid) return;
    if (next && paid.needsAmount) {
      setIsAsking(true);
      return;
    }
    setPending(next);
    if (next) await paid.mark();
    else await paid.undo();
    setPending(null);
  };

  return (
    <>
      <ItemRow
        name={name}
        detail={getProgress()}
        figure={amount}
        ariaLabel={`${name}, ${amount}`}
        slot={
          isAhead ? (
            <span
              className='grid size-5 shrink-0 place-items-center text-lg leading-none'
              aria-hidden='true'
            >
              {horizon.emoji ?? Array.from(cost.name.trim())[0]?.toUpperCase()}
            </span>
          ) : undefined
        }
        tick={
          isAhead
            ? undefined
            : {
                checked: pending ?? paid.isPaid,
                onChange: (next) => void toggle(next),
              }
        }
        onOpen={() => setIsOpen(true)}
      />
      {amountPayment && (
        <PaidAmountSheet
          payment={amountPayment}
          onMark={paid.mark}
          onClose={() => setIsAsking(false)}
        />
      )}
      {isOpen && (
        <HorizonSheet
          itemId={line.itemId}
          horizon={horizon}
          today={today}
          stance={stance}
          openCostId={isTrack ? cost.id : null}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}

const isOffline = (error: unknown) =>
  !navigator.onLine ||
  /offline|unavailable/i.test(error instanceof Error ? error.message : '');

/** Where a payment stands, short enough for one line. */
const getChecklistProgress = (payment: BillPayment) => {
  const { paid, fundedCents, totalCents } = payment;
  if (paid) {
    return `${paid.paidOn < payment.dueOn ? 'Paid ahead' : 'Paid'} ${formatDateOrdinalUTC(paid.paidOn)}`;
  }
  if (fundedCents <= 0) return null;
  if (fundedCents >= totalCents) return BILL_WORDS.readyToPay;
  return `${formatCentsShort(fundedCents)} of ${formatCentsShort(totalCents)} set aside`;
};

/** When a bill that is due now or already late was due. */
const getDueWord = (dueOn: number, today: number) => {
  if (dueOn > today) return null;
  return dueOn === today
    ? CHECKLIST_WORDS.dueToday
    : CHECKLIST_WORDS.wasDue(formatDateOrdinalUTC(dueOn));
};

const getDueText = (dueOn: number, today: number) =>
  getDueWord(dueOn, today) ??
  `due\u00a0${formatNearDayUTC(dueOn, today, formatDateOrdinalUTC).replace(/ /g, '\u00a0')}`;

const STAYS_SHOWN = 3;

/** What stays in the account the pay lands in: the largest set-aside items first and the rest folded, Free to Spend always shown last. */
function StaysList({ heading, stays }: { heading: string; stays: PayStays }) {
  const emojiOf = useRecordedEmojiResolver();
  const [isAllShown, setIsAllShown] = useState(false);
  const setAside = stays.items
    .filter((item) => item.itemId !== null)
    .sort((a, b) => b.cents - a.cents);
  const free = stays.items.filter((item) => item.itemId === null);
  const hiddenCount = setAside.length - STAYS_SHOWN;
  const shown = [
    ...(isAllShown ? setAside : setAside.slice(0, STAYS_SHOWN)),
    ...free,
  ];
  return (
    <div className='space-y-2'>
      <SectionDivider
        label={heading}
        trailing={
          <span className='text-sm font-medium tabular-nums'>
            <SensitiveValue>{formatCents(stays.totalCents)}</SensitiveValue>
          </span>
        }
      />
      <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
        {shown.map((item) => (
          <ItemRow
            key={item.itemId ?? 'free'}
            logoItemId={item.itemId}
            name={
              item.itemId === null ? ACCOUNT_MOVE_WORDS.staysFree : item.name
            }
            emoji={item.itemId === null ? null : emojiOf(null, item.itemId)}
            leading={
              item.itemId === null ? (
                <span
                  className='border-border bg-accent text-foreground grid size-10 shrink-0 place-items-center rounded-xl border'
                  aria-hidden='true'
                >
                  <Wallet className='h-5 w-5' />
                </span>
              ) : undefined
            }
            detail={
              item.itemId === null ? null : ACCOUNT_MOVE_WORDS.staysSetAside
            }
            figure={formatCents(item.cents)}
          />
        ))}
      </ul>
      {hiddenCount > 0 && (
        <Button
          type='button'
          variant='tertiary'
          aria-expanded={isAllShown}
          className='text-muted-foreground! h-auto min-h-10 w-full gap-1 text-sm font-normal'
          onClick={() => setIsAllShown((isShown) => !isShown)}
        >
          {isAllShown
            ? ACCOUNT_MOVE_WORDS.staysShowFewer
            : ACCOUNT_MOVE_WORDS.staysShowMore(hiddenCount)}
          <ChevronDown
            className={join('size-4', isAllShown && 'rotate-180')}
            aria-hidden='true'
          />
        </Button>
      )}
    </div>
  );
}

interface ChecklistScreenProps {
  day: ListedDay;
  /** `todo` is what there is to do now; `coming` is what the pay set aside for that isn't due yet, with nothing to tick. */
  part: 'todo' | 'coming';
  nextPayOn: number | null;
  /** Names the pay over what's coming from it, when a day has more than one. */
  heading?: string;
  /** The host's own heading already names the list, so a lone group adds none. */
  isHeaded?: boolean;
  due?: ReactNode;
  dueCount?: number;
  paidToday?: ReactNode;
  carded?: readonly CardedPayment[];
}

/** What to do with the money of a confirmed day: the bills it set money aside for, ready to pay or still waiting for the rest. */
function ChecklistScreen({
  day,
  part,
  nextPayOn,
  heading,
  isHeaded = false,
  due = null,
  dueCount = 0,
  paidToday = null,
  carded = [],
}: ChecklistScreenProps) {
  const record = useAppSelector((state) =>
    selectEffectiveSplit(state, day.dayKey),
  );
  const lines = record?.lines ?? [];
  const { user } = useAuth();
  const { addToast } = useToast();
  const maskText = useMaskedText();
  const { isHidden } = useValuesHidden();
  const today = todayAsUtcDate(useNow(60_000));
  const context = usePaydayContext(today);
  const lookahead = useDeferredLookahead(today, true);
  const billFacts = useBillFillFacts(today, null);
  const openDay = useAppSelector((state) => selectOpenDay(state, day.dayKey));
  const moves = useAppSelector((state) => state.runway.moves);
  // The memo code is explained until one transfer with a code has been ticked.
  const hasUsedCode = useAppSelector((state) =>
    state.runway.days.some((open) =>
      Object.values(open.moveNotes).some((note) => note.code !== null),
    ),
  );
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const isMarkingRef = useRef(false);
  const {
    done,
    moved: movedByLine,
    recorded,
  } = useAppSelector((state) => selectDayMoveState(state, today, day.dayKey));
  const tickLists = {
    doneLineIds: openDay?.doneLineIds ?? [],
    handDoneLineIds: openDay?.handDoneLineIds ?? [],
    handUndoneLineIds: openDay?.handUndoneLineIds ?? [],
  };

  const accounts = useAppSelector(selectAccounts);
  const accountMoves = useAppSelector((state) =>
    selectAccountMoves(state, today, day.dayKey),
  );
  const plan = useAppSelector((state) =>
    selectPayTransfers(state, today, day.dayKey),
  );
  const hasRoutes = useAppSelector(
    (state) => selectOpenRoutes(state).length > 0,
  );
  const { openRoutes } = useRunwayUrlState();
  const notes = openDay?.moveNotes ?? {};
  const liveIds = new Set(plan.transfers.map((transfer) => transfer.lineId));
  const hopRows = [
    ...plan.transfers.map((transfer) => {
      const isDone = done.has(transfer.lineId);
      const ref = toTickRef(day.dayKey, transfer.lineId);
      const moved = movedByLine.get(ref) ?? 0;
      // Moved in full but left unticked by the person: the row keeps its amount and says it has moved.
      const left =
        !isDone && moved > 0 && moved < transfer.cents
          ? toLeftTransfer(transfer, moved, recorded.get(ref))
          : null;
      return {
        view:
          isDone && notes[transfer.lineId]
            ? toNoteView(transfer.lineId, notes[transfer.lineId])
            : toHopView(left?.transfer ?? transfer, accounts),
        toAccountId: transfer.toAccountId,
        movedCents: isDone ? 0 : Math.min(moved, transfer.cents),
        leftCents: left?.transfer.cents ?? 0,
        usedCents: left?.usedCents ?? 0,
        covered: left?.covered ?? [],
      };
    }),
    ...Object.entries(notes)
      .filter(([lineId]) => done.has(lineId) && !liveIds.has(lineId))
      .map(([lineId, note]) => ({
        view: toNoteView(lineId, note),
        toAccountId: note.toAccountId,
        movedCents: 0,
        leftCents: 0,
        usedCents: 0,
        covered: [],
      })),
  ];
  const hasCode = hopRows.some((row) => row.view.code !== null);
  const moveDoneCount = hopRows.filter((row) =>
    done.has(row.view.lineId),
  ).length;
  const landing = accounts.find((entry) => entry.id === plan.stays?.accountId);
  const [isPickingMain, setIsPickingMain] = useState(false);
  const isLandingUnknown =
    accounts.length >= 2 &&
    plan.transfers.some((transfer) => transfer.fromAccountId === null);
  const steps = getPaydaySteps(
    { dayKey: day.dayKey, on: day.on, lines },
    { ...context, nextPayOn },
  );
  const rows = {
    ...steps,
    today: {
      ...steps.today,
      bills: omitCardedRows(steps.today.bills, carded),
      costs: omitCardedRows(steps.today.costs, carded),
    },
    comingUp: {
      ...steps.comingUp,
      bills: omitCardedItems(steps.comingUp.bills, carded),
      costs: omitCardedItems(steps.comingUp.costs, carded),
    },
    later: {
      ...steps.later,
      bills: omitCardedItems(steps.later.bills, carded),
      costs: omitCardedItems(steps.later.costs, carded),
    },
  };
  const dueCostRows = rows.today.costs;
  const costDoneCount = dueCostRows.filter(
    ({ payment }) => payment.paid,
  ).length;
  // A late bill paid today stays listed, but its next payment isn't something to tick.
  const ready = rows.today.bills.filter(
    (row) => !isQuietBillRow(row, today) || isBillRowLate(row, billFacts),
  );
  const isSettled = (row: (typeof ready)[number]) =>
    isBillRowSettled(row, billFacts, done);
  const isShort = (row: (typeof ready)[number]) =>
    getRowShortCents(row, nextPayOn, context) > 0 || isPartFunded(row.payment);
  const hasMarkable = ready.some(
    (row) => row.payment?.paid === null && !isShort(row),
  );
  const doneCount = ready.filter(isSettled).length;
  // A late bill or cost with no row on this day counts too; until the look-ahead is read, none is ruled out.
  const hasLateBill =
    lookahead === null ||
    isAnythingLate(lookahead) ||
    [...steps.today.bills, ...steps.comingUp.bills, ...steps.later.bills].some(
      (row) => isBillRowLate(row, billFacts),
    );
  const isAllSettled = isEveryBillSettled({
    doneCount,
    readyCount: ready.length,
    hasLateBill,
    dueCount,
  });
  const hasCosts = dueCostRows.length > 0;
  const namesBills = hasCosts || accountMoves.length > 0;

  const markAll = async () => {
    if (!user || isMarkingRef.current) return;
    if (!navigator.onLine) {
      addToast({
        title: CHECKLIST_R3_WORDS.markAllFailed,
        description: CHECKLIST_R3_WORDS.needsConnection,
        type: 'error',
      });
      return;
    }
    const open = ready.filter(
      (row) => row.payment !== null && row.payment.paid === null,
    );
    const hasEarlierLate = (row: (typeof ready)[number]) =>
      row.payment !== null &&
      isLeftForOlder(
        row.line.itemId,
        row.payment.dueOn,
        new Set(
          open.flatMap((other) =>
            other.line.itemId !== row.line.itemId ||
            other.payment === null ||
            needsPaidAmount(other.payment) ||
            isShort(other)
              ? []
              : [other.payment.dueOn],
          ),
        ),
        billFacts,
      );
    const later = open.filter((row) => !isShort(row) && hasEarlierLate(row));
    const short = open.filter(isShort);
    const varying = open.filter(
      (row) => !isShort(row) && needsPaidAmount(row.payment),
    );
    const unpaid = open.flatMap((row) =>
      row.payment === null ||
      needsPaidAmount(row.payment) ||
      isShort(row) ||
      hasEarlierLate(row)
        ? []
        : [{ billId: row.line.itemId, payment: row.payment }],
    );
    const lineIds = ready
      .filter(
        (row) =>
          !done.has(row.line.lineId) &&
          !isShort(row) &&
          !later.includes(row) &&
          !(needsPaidAmount(row.payment) && row.payment?.paid === null),
      )
      .map((row) => row.line.lineId);
    const namesOf = (left: typeof open) =>
      left.map((row) => getLineTitle(row.line));
    const leftNote = [
      ...(later.length === 0
        ? []
        : [PAID_AMOUNT_WORDS.leftLate(namesOf(later))]),
      ...(short.length === 0
        ? []
        : [PAID_AMOUNT_WORDS.leftShort(namesOf(short))]),
      ...(varying.length === 0
        ? []
        : [PAID_AMOUNT_WORDS.leftForTick(namesOf(varying))]),
    ].join('. ');
    const dayLines = { dayId: day.dayKey, lineIds, stood: tickLists };
    if (leftNote && unpaid.length === 0 && lineIds.length === 0) {
      addToast({ title: leftNote, type: 'info' });
      return;
    }
    const getBillName = (billId: string) => {
      const row = ready.find((entry) => entry.line.itemId === billId);
      return row ? getLineTitle(row.line) : '';
    };
    isMarkingRef.current = true;
    setIsMarkingAll(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const before = store.getState();
      const written = await markBillsPaid(
        user.uid,
        encryption,
        unpaid.map(({ billId, payment }) =>
          readHandMark(
            store.getState(),
            todayAsUtcDate(),
            billId,
            payment,
            payment.totalCents,
            moves,
          ),
        ),
        dayLines,
      );
      const { cards } = store.getState().runway;
      const chargedCards = [
        ...new Set(
          written.flatMap(({ cardId }) => {
            const card = cards.find((entry) => entry.id === cardId);
            return card ? [getCardName(card, cards)] : [];
          }),
        ),
      ];
      // Only what was written: a row paid meanwhile is skipped.
      const effect = readPaidEffect(
        before,
        todayAsUtcDate(),
        unpaid
          .filter(({ billId, payment }) =>
            written.some(
              (mark) => mark.billId === billId && mark.dueOn === payment.dueOn,
            ),
          )
          .map((mark) => ({ ...mark, amountCents: mark.payment.totalCents })),
      );
      addToast({
        title:
          written.length === 0 && unpaid.length > 0
            ? CHECKLIST_R3_WORDS.nothingToMark
            : CHECKLIST_R3_WORDS.markedAllPaid(written.length),
        description:
          [
            written.length === 0
              ? undefined
              : maskText(
                  describePaidEffect(
                    effect,
                    formatCentsShort,
                    { isDone: true, isHidden },
                    written.length > 1 ? getBillName : null,
                  ).join(', and '),
                ) || undefined,
            chargedCards.length === 0
              ? undefined
              : CARD_WORDS.chargedTo(chargedCards.join(', ')),
            leftNote,
          ]
            .filter(Boolean)
            .join('. ') || undefined,
        type: 'success',
        action:
          written.length === 0 && lineIds.length === 0
            ? undefined
            : {
                label: ITEM_SHEET_R2_WORDS.undo,
                onClick: () => void undoAll(written, dayLines),
              },
      });
    } catch (markError) {
      if (markError instanceof PartlyMarkedError) {
        const marked = markError.written;
        addToast({
          title: CHECKLIST_R3_WORDS.partlyMarked(marked.length, unpaid.length),
          description: isOffline(markError.cause)
            ? CHECKLIST_R3_WORDS.restNeedsConnection
            : CHECKLIST_R3_WORDS.restNotSaved,
          type: 'error',
          duration: UNDO_WINDOW_MS,
          action: {
            label: ITEM_SHEET_R2_WORDS.undo,
            onClick: () => void undoAll(marked, dayLines),
          },
        });
        return;
      }
      addToast({
        title: CHECKLIST_R3_WORDS.markAllFailed,
        description: isOffline(markError)
          ? CHECKLIST_R3_WORDS.needsConnection
          : 'Nothing was changed.',
        type: 'error',
      });
    } finally {
      isMarkingRef.current = false;
      setIsMarkingAll(false);
    }
  };

  const undoAll = async (
    written: Awaited<ReturnType<typeof markBillsPaid>>,
    dayLines: DayTickLines,
  ) => {
    if (!user) return;
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const count = await undoBillsPaid(
        user.uid,
        encryption,
        written,
        dayLines,
      );
      addToast({
        title: CHECKLIST_R3_WORDS.undoneAll(count),
        type: 'success',
      });
    } catch (undoError) {
      addToast({
        title: 'Those bills are still marked paid',
        description: isOffline(undoError)
          ? CHECKLIST_R3_WORDS.needsConnection
          : 'Nothing was changed.',
        type: 'error',
      });
    }
  };

  const setDone = async (lineIds: readonly string[], isDone: boolean) => {
    if (!user) return;
    try {
      await setLinesDone(
        user.uid,
        day.dayKey,
        lineIds,
        isDone,
        tickLists,
        isDone
          ? toMoveNotes(
              plan.transfers.filter((transfer) =>
                lineIds.includes(transfer.lineId),
              ),
              accounts,
            )
          : undefined,
      );
    } catch (tickError) {
      console.error('Checklist tick failed', tickError);
      addToast({
        title: CHECKLIST_WORDS.tickFailed,
        description: getErrorMessage(tickError, ''),
        type: 'error',
      });
    }
  };

  const renderQuiet = (quiet: typeof rows.comingUp) => (
    <>
      {quiet.costs.length > 0 && (
        <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
          {quiet.costs.map(({ line, horizon, cost, payment }) => (
            <ChecklistCostRow
              key={line.lineId}
              line={line}
              horizon={horizon}
              cost={cost}
              payment={payment}
              today={today}
              isAhead
            />
          ))}
        </ul>
      )}
      {quiet.bills.length > 0 && (
        <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
          {quiet.bills.map(({ line, payment, isAuto, isAhead, isWaiting }) => (
            <ChecklistBillRow
              key={line.lineId}
              line={line}
              payment={payment}
              today={today}
              isDone={false}
              isAuto={isAuto}
              isAhead={isAhead}
              isWaiting={isWaiting}
              shortCents={getRowShortCents(
                { line, payment, isAuto, isAhead, isWaiting },
                nextPayOn,
                context,
              )}
              hasFreeToSpend={context.freeToSpendCents !== null}
              dayKey={day.dayKey}
              onDone={(isDone) => setDone([line.lineId], isDone)}
            />
          ))}
        </ul>
      )}
    </>
  );

  if (part === 'coming') {
    const soonCount = rows.comingUp.bills.length + rows.comingUp.costs.length;
    const laterCount = rows.later.bills.length + rows.later.costs.length;
    const isNextPayIn = nextPayOn !== null && nextPayOn <= today;
    const isLaterShown = laterCount > 0 && !isNextPayIn;
    if (soonCount === 0 && !isLaterShown) return null;
    return (
      <div className='space-y-3'>
        {heading && soonCount > 0 && <SectionDivider label={heading} />}
        {soonCount > 0 && (
          <div data-before-next-pay className='space-y-3'>
            {renderQuiet(rows.comingUp)}
          </div>
        )}
        {isLaterShown && (
          <FoldedSection label={PAYDAY_WORDS.afterNextPay} count={laterCount}>
            {renderQuiet(rows.later)}
          </FoldedSection>
        )}
      </div>
    );
  }

  if (
    due === null &&
    paidToday === null &&
    rows.today.bills.length === 0 &&
    hopRows.length === 0 &&
    dueCostRows.length === 0
  )
    return null;
  const isNothingOpen =
    due === null &&
    isAllSettled &&
    dueCostRows.every(({ payment }) => payment.paid) &&
    hopRows.every((row) => done.has(row.view.lineId));

  return (
    <section aria-label={CHECKLIST_WORDS.title} className='space-y-3'>
      {heading && (
        <SectionDivider
          label={isNothingOpen ? PAYDAY_WORDS.doneHeading : heading}
        />
      )}
      {ready.length > 1 && (isAllSettled || hasMarkable) && (
        <div className='border-border flex min-h-12 items-center gap-3 rounded-2xl border bg-(--color-card) px-3'>
          {isAllSettled ? (
            <span className='flex w-5 shrink-0 justify-center text-lg'>
              <TickMark />
            </span>
          ) : (
            <AppCheckbox
              checked={isMarkingAll}
              indeterminate={!isMarkingAll && doneCount > 0}
              disabled={isMarkingAll}
              onCheckedChange={(next) => {
                if (next) void markAll();
              }}
              aria-label={
                namesBills
                  ? CHECKLIST_WORDS.allBillsPaidAction
                  : ITEM_SHEET_R2_WORDS.everythingPaid
              }
            />
          )}
          <span className='min-w-0 flex-1 font-medium'>
            {isAllSettled
              ? namesBills
                ? CHECKLIST_WORDS.allBillsPaid
                : CHECKLIST_R3_WORDS.allPaid
              : namesBills
                ? CHECKLIST_WORDS.allBillsPaidAction
                : ITEM_SHEET_R2_WORDS.everythingPaid}
          </span>
          <span className='text-muted-foreground text-sm whitespace-nowrap tabular-nums'>
            {doneCount} of {ready.length}
          </span>
        </div>
      )}
      {rows.today.bills.length > 0 && (
        <ChecklistGroup
          label={
            isHeaded && hopRows.length === 0 && !hasCosts
              ? undefined
              : CHECKLIST_WORDS.billsGroup
          }
          doneCount={doneCount}
          total={ready.length}
        >
          {rows.today.bills.map((row) => (
            <ChecklistBillRow
              key={row.line.lineId}
              line={row.line}
              payment={row.payment}
              today={today}
              isDone={done.has(row.line.lineId)}
              isAuto={row.isAuto}
              isAhead={row.isAhead}
              isWaiting={
                row.isWaiting &&
                (!ready.includes(row) || isBillRowLate(row, billFacts))
              }
              shortCents={getRowShortCents(row, nextPayOn, context)}
              hasFreeToSpend={context.freeToSpendCents !== null}
              dayKey={day.dayKey}
              onDone={(isDone) => setDone([row.line.lineId], isDone)}
            />
          ))}
        </ChecklistGroup>
      )}
      {hopRows.length > 0 && (
        <>
          <SectionDivider
            label={ACCOUNT_MOVE_WORDS.group}
            trailing={
              hasCode && hasUsedCode ? (
                <HelpTip title={ACCOUNT_MOVE_WORDS.group}>
                  {ACCOUNT_MOVE_WORDS.hint}
                </HelpTip>
              ) : undefined
            }
          />
          {hopRows.length > 1 && (
            <div className='border-border flex min-h-12 items-center gap-3 rounded-2xl border bg-(--color-card) px-3'>
              <AppCheckbox
                checked={moveDoneCount === hopRows.length}
                indeterminate={
                  moveDoneCount > 0 && moveDoneCount < hopRows.length
                }
                onCheckedChange={(next) =>
                  void setDone(
                    hopRows.map((row) => row.view.lineId),
                    Boolean(next),
                  )
                }
                aria-label={ACCOUNT_MOVE_WORDS.markAll}
              />
              <span className='min-w-0 flex-1 font-medium'>
                {ACCOUNT_MOVE_WORDS.markAll}
              </span>
              <span className='text-muted-foreground text-sm whitespace-nowrap tabular-nums'>
                {moveDoneCount} of {hopRows.length}
              </span>
            </div>
          )}
          <ChecklistGroup doneCount={moveDoneCount} total={hopRows.length}>
            {hopRows.map((row) => (
              <MoveRow
                key={row.view.lineId}
                view={row.view}
                accounts={accounts}
                move={
                  accountMoves.find(
                    (move) => move.accountId === row.toAccountId,
                  ) ?? null
                }
                toAccountId={row.toAccountId}
                isDone={done.has(row.view.lineId)}
                onDone={(isDone) => void setDone([row.view.lineId], isDone)}
                movedCents={row.movedCents}
                leftCents={row.leftCents}
                usedCents={row.usedCents}
                covered={row.covered}
              />
            ))}
          </ChecklistGroup>
          {hasCode && !hasUsedCode && (
            <p className='text-muted-foreground px-1 text-sm'>
              {ACCOUNT_MOVE_WORDS.hint}
            </p>
          )}
          {isLandingUnknown && (
            <ActionGroup>
              <ActionRow
                isGrouped
                hasChevron
                icon={<Landmark />}
                label={ACCOUNT_MOVE_WORDS.landingDoor}
                subtitle={ACCOUNT_MOVE_WORDS.landingDoorSub}
                onClick={() => setIsPickingMain(true)}
              />
            </ActionGroup>
          )}
          {isPickingMain && (
            <MainAccountSheet onClose={() => setIsPickingMain(false)} />
          )}
          {!hasRoutes &&
            plan.transfers.some((transfer) => transfer.isUnrouted) && (
              <ActionGroup>
                <ActionRow
                  isGrouped
                  hasChevron
                  icon={<Signpost />}
                  label={ACCOUNT_MOVE_WORDS.routesDoor}
                  subtitle={ACCOUNT_MOVE_WORDS.routesDoorSub}
                  onClick={openRoutes}
                />
              </ActionGroup>
            )}
          {plan.stays !== null && plan.stays.items.length > 0 && landing && (
            <StaysList
              heading={ACCOUNT_MOVE_WORDS.staysHeading(
                getAccountMoveName(landing, accounts),
              )}
              stays={plan.stays}
            />
          )}
        </>
      )}
      {hasCosts && (
        <ChecklistGroup
          label={CHECKLIST_WORDS.costsGroup}
          doneCount={costDoneCount}
          total={dueCostRows.length}
        >
          {dueCostRows.map(({ line, horizon, cost, payment }) => (
            <ChecklistCostRow
              key={line.lineId}
              line={line}
              horizon={horizon}
              cost={cost}
              payment={payment}
              today={today}
              isAhead={false}
            />
          ))}
        </ChecklistGroup>
      )}
      {due}
      {paidToday !== null && (
        <div className='space-y-2'>
          {!(heading && isNothingOpen) && (
            <SectionDivider label={PAYDAY_WORDS.doneHeading} />
          )}
          {paidToday}
        </div>
      )}
    </section>
  );
}

export default ChecklistScreen;
