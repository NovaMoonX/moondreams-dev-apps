import { useEffect, useRef, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { TriangleAlert } from 'lucide-react';
import { shallowEqual } from 'react-redux';

import ActionRow from '@/components/ActionRow';
import StepGuide from '@/components/StepGuide';
import Subview from '@/components/Subview';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAuth } from '@/hooks/useAuth';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { useAppSelector } from '@/store';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import SectionDivider from '@/components/SectionDivider';
import DueNow from '@apps/runway/components/DueNow';
import DuePaid from '@apps/runway/components/DuePaid';
import { BillSheet } from '@apps/runway/components/BillRow';
import ItemRow from '@apps/runway/components/ItemRow';
import { useDueNow } from '@apps/runway/hooks/useDueNow';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  CHECKLIST_WORDS,
  DRAFT_WORDS,
  MISSED_PAY_WORDS,
  NEEDS_LOOK_WORDS,
  PAYDAY_WORDS,
} from '@apps/runway/constants';
import NotArrivedView from '@apps/runway/screens/days/NotArrivedView';
import { getLineTitle } from '@apps/runway/engine/differences';
import { PayCoverContext, useRowCover } from '@apps/runway/components/PayCover';
import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import type { BillPayment } from '@apps/runway/engine/demands';
import type { Cents } from '@apps/runway/types';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import ChecklistScreen from '@apps/runway/screens/days/ChecklistScreen';
import ConfirmSheet from '@apps/runway/screens/days/ConfirmSheet';
import CorrectSheet from '@apps/runway/screens/days/CorrectSheet';
import ComingExtras from '@apps/runway/screens/days/payday/ComingExtras';
import PayAnswer, {
  type KeptAnswer,
  type LightPay,
} from '@apps/runway/screens/days/payday/PayAnswer';
import LightPaySheet from '@apps/runway/components/LightPaySheet';
import { usePayDays } from '@apps/runway/screens/days/payday/usePayDays';
import { useTodoCount } from '@apps/runway/screens/days/payday/useTodoCount';
import { savePaydayStep } from '@apps/runway/store/actions/planActions';
import {
  selectBillPayments,
  selectBills,
  selectComingDays,
  selectEffectiveSplit,
  selectIsDayCorrectable,
  selectDraft,
  selectStance,
  type DraftView,
} from '@apps/runway/store/selectors/runwaySelectors';
import { useComingDraft } from '@apps/runway/hooks/useComingDraft';

import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import { effectiveStance } from '@apps/runway/engine/stance';
import {
  getLeftStep,
  PAYDAY_DONE_STEP,
  getBackStep,
  getStillToPayNames,
  getPayGaps,
  placeCovers,
  getUnsaidGaps,
  type CardedPayment,
} from '@apps/runway/utils/paydaySteps';
import type { ListedDay } from '@apps/runway/engine/depositDays';

const getPayName = (day: ListedDay) => day.sourceName ?? day.payLineName;

function ConfirmedPay({ day }: { day: ListedDay }) {
  const [isCorrecting, setIsCorrecting] = useState(false);
  const record = useAppSelector((state) =>
    selectEffectiveSplit(state, day.dayKey),
  );
  const isCorrectable = useAppSelector((state) =>
    selectIsDayCorrectable(state, day.dayKey),
  );
  return (
    <div className='border-border flex min-h-14 items-center gap-3 rounded-2xl border bg-(--color-card) px-3 py-2'>
      <span className='min-w-0 flex-1'>
        <span className='block font-medium break-words'>
          {getPayName(day)}
          {record && (
            <MaskedText>{` · ${formatCentsShort(record.arrivedCents)}`}</MaskedText>
          )}
        </span>
        <span className='text-muted-foreground block text-sm'>
          {day.arrivedOn === null
            ? PAYDAY_WORDS.confirmed
            : PAYDAY_WORDS.cameIn(formatDateOrdinalUTC(day.arrivedOn))}
        </span>
      </span>
      {isCorrectable && record && (
        <Button
          type='button'
          variant='secondary'
          size='sm'
          className='min-h-10 shrink-0'
          onClick={() => setIsCorrecting(true)}
        >
          {PAYDAY_WORDS.changeIt}
        </Button>
      )}
      {isCorrecting && record && (
        <CorrectSheet
          key={record.recordId}
          dayKey={day.dayKey}
          base={record}
          onClose={() => setIsCorrecting(false)}
        />
      )}
    </div>
  );
}

/** What the pays left short; a bill with no row of its own on the step comes back as one to draw. */
function usePayGaps(
  days: readonly ListedDay[],
  carded: readonly CardedPayment[],
  billRows: readonly {
    billId: string;
    dueOn: number;
    saysCover: boolean;
    ownDueOn: number;
  }[],
) {
  const { isHidden } = useValuesHidden();
  const records = useAppSelector(
    (state) => days.map((day) => selectEffectiveSplit(state, day.dayKey)),
    shallowEqual,
  );
  const today = todayAsUtcDate();
  const facts = useBillFillFacts(today, null);
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const items = useAppSelector((state) => state.runway.items);
  const billIds = new Set(
    items.filter((item) => item.kind === 'bill').map((item) => item.id),
  );
  const gaps = getPayGaps(
    days.map((day, index) => ({
      payOn: day.on,
      lines: records[index]?.lines ?? [],
    })),
    billIds,
    comingDays,
    facts,
  ).map(({ line, covers, shortCents, dueOn }) => ({
    billId: line.itemId,
    covers,
    dueOn,
    name: getLineTitle(line) || DRAFT_WORDS.billFallback,
    short: shortCents,
  }));
  const money = (cents: Cents) => (isHidden ? null : formatCents(cents));
  const listed = new Set([
    ...carded.map((entry) => entry.id),
    ...billRows.map((row) => row.billId),
  ]);
  const rows = gaps.flatMap(({ billId, name, short, dueOn }) =>
    short > 0 && dueOn !== null && !listed.has(billId)
      ? [{ billId, name, short, dueOn }]
      : [],
  );
  const shorts = getUnsaidGaps(
    gaps.filter((gap) => !rows.some((row) => row.billId === gap.billId)),
    carded,
    billRows,
    facts,
  ).map((gap) =>
    isHidden ? gap.name : `${gap.name} ${formatCents(gap.short)}`,
  );
  const placed = placeCovers(gaps, [
    ...billRows.map((row) => ({
      billId: row.billId,
      dueOn: row.ownDueOn,
      saysCover: row.saysCover,
    })),
    ...[
      ...carded.map((entry) => ({ billId: entry.id, dueOn: entry.dueOn })),
      ...rows,
    ].map(({ billId, dueOn }) => ({ billId, dueOn, saysCover: false })),
  ]);
  return {
    notes: placed.elsewhere.map(({ billId, cents }) =>
      PAYDAY_WORDS.freeCovers(
        gaps.find((gap) => gap.billId === billId)?.name ??
          DRAFT_WORDS.billFallback,
        money(cents),
      ),
    ),
    covers: placed.onRows,
    shorts,
    hasShort: shorts.length > 0,
    rows,
  };
}

type ShortBill = ReturnType<typeof usePayGaps>['rows'][number];

function ShortBillRow({
  row,
  payment,
  onOpen,
}: {
  row: ShortBill;
  payment: BillPayment | null;
  onOpen: () => void;
}) {
  const { isHidden } = useValuesHidden();
  const cover = useRowCover(row.billId, row.dueOn, payment?.totalCents ?? null);
  const short = isHidden
    ? NEEDS_LOOK_WORDS.short
    : CHECKLIST_WORDS.shortFor(
        formatCentsShort(row.short),
        formatDateOrdinalUTC(row.dueOn),
      );
  return (
    <ItemRow
      itemId={row.billId}
      name={row.name}
      detail={[short, cover].filter(Boolean).join(' · ')}
      isDetailWarning={!isHidden}
      isDetailInked
      figure={payment ? formatCents(payment.totalCents) : null}
      onOpen={onOpen}
    />
  );
}

function ShortBillRows({
  rows,
  today,
}: {
  rows: readonly ShortBill[];
  today: number;
}) {
  const bills = useAppSelector((state) => selectBills(state, today));
  const payments = useAppSelector((state) => selectBillPayments(state, today));
  const stance = useAppSelector(selectStance);
  const [opened, setOpened] = useState<ShortBill | null>(null);
  const openBill = bills.find(({ item }) => item.id === opened?.billId) ?? null;
  const getPayment = ({ billId, dueOn }: ShortBill) =>
    (payments[billId] ?? []).find((entry) => entry.dueOn === dueOn) ?? null;

  return (
    <>
      <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
        {rows.map((row) => (
          <ShortBillRow
            key={row.billId}
            row={row}
            payment={getPayment(row)}
            onOpen={() => setOpened(row)}
          />
        ))}
      </ul>
      {opened && openBill && (
        <BillSheet
          key={openBill.item.id}
          billId={openBill.item.id}
          bill={openBill.version.payload}
          payment={getPayment(opened)}
          planStance={stance}
          today={today}
          onBack={() => setOpened(null)}
          onClose={() => setOpened(null)}
        />
      )}
    </>
  );
}

/** Holds step 2 back until what is left to do can be read, then decides once whether to stop on it. */
function ArriveAtToday({
  isReady,
  onArrive,
}: {
  isReady: boolean;
  onArrive: () => void;
}) {
  const latest = useRef(onArrive);
  useEffect(() => {
    latest.current = onArrive;
  });
  useEffect(() => {
    if (!isReady) return;
    const timer = window.setTimeout(() => latest.current(), 0);
    return () => window.clearTimeout(timer);
  }, [isReady]);
  return (
    <p className='text-muted-foreground text-sm'>{PAYDAY_WORDS.gettingIt}</p>
  );
}

interface PaydayWalkProps {
  dayKey: string;
  onClose: () => void;
}

function PaydayWalk({ dayKey, onClose }: PaydayWalkProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { showOnPlan } = useRunwayUrlState();
  const { isHidden } = useValuesHidden();
  const { today, days: payDays, nextPayOn } = usePayDays(dayKey);
  const progress = useAppSelector(
    (state) => state.runway.plan?.paydaySteps ?? null,
  );
  const [chosenStep, setChosenStep] = useState<number | null>(null);
  const confirmed = payDays.filter((day) => day.status === 'confirmed');
  const open = payDays.filter((day) => day.status !== 'confirmed');
  // A second pay that hasn't come never holds back the steps of the one that has.
  const reached = chosenStep ?? getLeftStep(progress, dayKey) ?? 1;
  const current =
    reached > 1 && confirmed.length > 0 ? null : (open[0] ?? null);
  const days = current ? payDays : confirmed;
  const view = useComingDraft(current?.dayKey ?? null, today);
  // The pay itself needs no walk, so it shows from the draft of the pay alone.
  const aloneView = useAppSelector((state) =>
    view === undefined && current
      ? selectDraft(state, current.dayKey, today)
      : null,
  );
  const payView = view === undefined ? aloneView : view;
  const lookahead = useDeferredLookahead(today, true);
  // One string, so the store's answer compares equal until a line really changes.
  const planStance = useAppSelector(selectStance);
  const [light, setLight] = useState<LightPay | null>(null);
  const [kept, setKept] = useState<KeptAnswer | null>(null);
  const [missed, setMissed] = useState<ListedDay | null>(null);
  const [placing, setPlacing] = useState<{
    pay: LightPay;
    view: DraftView;
    isTyped: boolean;
  } | null>(null);
  const step = current ? 1 : reached;

  const keep = async (
    next: number,
    confirmedKeys = confirmed.map(({ dayKey: key }) => key),
  ) => {
    if (!user) return;
    try {
      await savePaydayStep(
        user.uid,
        await getRunwayEncryption(user.uid),
        confirmedKeys,
        next,
      );
    } catch (saveError) {
      console.error('Payday step did not save', saveError);
      addToast({ title: PAYDAY_WORDS.notSaved, type: 'error' });
    }
  };
  const goTo = (next: number) => {
    setChosenStep(next);
    void keep(next);
  };
  const leaveFor = (go: () => void) => {
    onClose();
    afterBackLayersClose(go);
  };

  const dueNow = useDueNow(days, lookahead, today);
  const { carded } = dueNow;
  const todos = useTodoCount(days, today, nextPayOn, carded);
  const askCount = dueNow.count;
  const gaps = usePayGaps(days, carded, todos.billRows);
  const isNothingToDo =
    todos.rows + askCount + gaps.notes.length + gaps.rows.length === 0 &&
    !gaps.hasShort;
  const todayCount = todos.open + askCount + gaps.rows.length;
  const isShortHeading = todayCount === 0 && gaps.hasShort;
  const toPayNames = getStillToPayNames(todos.toPay, carded, dueNow.pastCards);
  const [isArriving, setIsArriving] = useState(false);
  const enterToday = () => {
    setIsArriving(true);
    setChosenStep(2);
  };

  const confirmStep = () => {
    if (open.length !== 1) return;
    enterToday();
    void keep(
      2,
      payDays.map((day) => day.dayKey),
    );
  };
  const arrive = () => {
    setIsArriving(false);
    if (isNothingToDo) goTo(3);
  };

  const renderStep = () => {
    if (current) {
      if (!payView) {
        return (
          <p className='text-muted-foreground text-sm'>
            {PAYDAY_WORDS.gettingIt}
          </p>
        );
      }
      return (
        <PayAnswer
          key={current.dayKey}
          view={payView}
          isWorkingOut={view === undefined}
          today={today}
          kept={kept?.dayKey === current.dayKey ? kept : null}
          onKeep={setKept}
          onLight={setLight}
          onPlace={(pay, placed, isTyped) =>
            setPlacing({ pay, view: placed, isTyped })
          }
          onConfirmed={confirmStep}
          onNotArrived={() => setMissed(current)}
          onExit={
            confirmed.length > 0
              ? () => {
                  enterToday();
                  void keep(2);
                }
              : payView.day.amount.lowCents !== payView.day.amount.highCents
                ? onClose
                : undefined
          }
          exitLabel={PAYDAY_WORDS.notHereYet}
        >
          {confirmed.map((day) => (
            <ConfirmedPay key={day.dayKey} day={day} />
          ))}
        </PayAnswer>
      );
    }
    if (step === 1) {
      return (
        <StepGuide
          title={PAYDAY_WORDS.steps[0]}
          primary={{
            label: PAYDAY_WORDS.next(isNothingToDo ? 2 : 1),
            onClick: () => goTo(isNothingToDo ? 3 : 2),
          }}
        >
          <div className='space-y-2'>
            {days.map((day) => (
              <ConfirmedPay key={day.dayKey} day={day} />
            ))}
          </div>
        </StepGuide>
      );
    }
    if (step === 2 && isArriving) {
      return <ArriveAtToday isReady={lookahead !== null} onArrive={arrive} />;
    }
    if (step === 2) {
      return (
        <StepGuide
          title={
            isShortHeading
              ? MISSED_PAY_WORDS.stillShort
              : PAYDAY_WORDS.todayTitle(todayCount)
          }
          primary={{ label: PAYDAY_WORDS.next(2), onClick: () => goTo(3) }}
          onExit={onClose}
          exitLabel={PAYDAY_WORDS.finishLater}
        >
          <PayCoverContext.Provider value={gaps.covers}>
            <div className='space-y-4'>
              {gaps.rows.length > 0 && (
                <ShortBillRows rows={gaps.rows} today={today} />
              )}
              {gaps.hasShort && (
                <p
                  className={join(
                    'flex items-start gap-1.5 text-sm',
                    isHidden
                      ? 'text-muted-foreground'
                      : 'text-(--runway-warning-ink)',
                  )}
                >
                  <TriangleAlert
                    className='mt-0.5 size-3.5 shrink-0'
                    aria-hidden='true'
                  />
                  <span className='min-w-0'>
                    <MaskedText>
                      {isShortHeading
                        ? gaps.shorts.join(', ')
                        : PAYDAY_WORDS.stillShort(gaps.shorts)}
                    </MaskedText>
                  </span>
                </p>
              )}
              {gaps.notes.length > 0 && (
                <div className='text-muted-foreground space-y-1 text-sm'>
                  {gaps.notes.map((note) => (
                    <p key={note}>
                      <MaskedText>{note}</MaskedText>
                    </p>
                  ))}
                </div>
              )}
              <div className='peer space-y-4'>
                {days.map((day) => (
                  <ChecklistScreen
                    key={day.dayKey}
                    day={day}
                    part='todo'
                    nextPayOn={nextPayOn}
                    carded={carded}
                    dueCount={askCount}
                  />
                ))}
                <DueNow due={dueNow} today={today} />
                {dueNow.paidToday.bills.length + dueNow.paidToday.costs.length >
                  0 && (
                  <div className='space-y-2'>
                    <SectionDivider label={PAYDAY_WORDS.doneHeading} />
                    <DuePaid paid={dueNow.paidToday} today={today} />
                  </div>
                )}
              </div>
              <p className='text-muted-foreground hidden text-sm peer-has-[[role=checkbox]]:block'>
                {PAYDAY_WORDS.todayNote}
              </p>
            </div>
          </PayCoverContext.Provider>
        </StepGuide>
      );
    }
    return (
      <StepGuide
        title={PAYDAY_WORDS.comingTitle}
        primary={{
          label: PAYDAY_WORDS.next(3),
          onClick: () => {
            void keep(PAYDAY_DONE_STEP);
            onClose();
          },
        }}
        onExit={onClose}
        exitLabel={PAYDAY_WORDS.finishLater}
      >
        <div className='flex flex-col gap-4'>
          {toPayNames.length > 0 && (
            <ActionRow
              hasChevron
              icon={<TriangleAlert />}
              label={PAYDAY_WORDS.stillToPay}
              subtitle={PAYDAY_WORDS.payNames(toPayNames)}
              onClick={() => setChosenStep(2)}
            />
          )}
          <div className='peer order-2 space-y-4'>
            {days.map((day) => (
              <ChecklistScreen
                key={day.dayKey}
                day={day}
                part='coming'
                nextPayOn={nextPayOn}
                carded={carded}
                heading={days.length > 1 ? getPayName(day) : undefined}
              />
            ))}
            <ComingExtras
              today={today}
              nextPayOn={nextPayOn}
              onOpenEvent={(itemId) =>
                leaveFor(() => void showOnPlan('horizon', { itemId }))
              }
            />
          </div>
          <p className='text-muted-foreground order-1 hidden text-sm peer-has-[[data-before-next-pay]]:block'>
            {PAYDAY_WORDS.comingLead(
              nextPayOn === null ? null : formatDateOrdinalUTC(nextPayOn),
            )}
          </p>
          <p className='text-muted-foreground order-1 text-sm peer-has-[[data-before-next-pay]]:hidden'>
            {PAYDAY_WORDS.nothingComing}
          </p>
        </div>
      </StepGuide>
    );
  };

  return (
    <Subview
      title={PAYDAY_WORDS.payday}
      overlay
      onClose={onClose}
      onBack={
        step > 1
          ? () => setChosenStep(getBackStep(step, isNothingToDo))
          : undefined
      }
      headerAction={<ValuesEyeButton />}
    >
      <ol aria-label={PAYDAY_WORDS.stepsLabel} className='mb-4 flex gap-2'>
        {PAYDAY_WORDS.steps.map((name, index) => (
          <li
            key={name}
            aria-current={index + 1 === step ? 'step' : undefined}
            className={join(
              'flex-1 border-t-4 pt-1.5 text-xs whitespace-nowrap',
              index + 1 <= step ? 'border-primary' : 'border-muted',
              index + 1 === step ? 'font-semibold' : 'text-muted-foreground',
            )}
          >
            {index + 1 < step ? (
              <Button
                type='button'
                variant='base'
                className="relative block h-auto min-h-0! w-full rounded-none p-0! text-left! text-xs leading-4 font-normal before:absolute before:inset-x-0 before:-inset-y-3 before:content-['']"
                onClick={() => setChosenStep(index + 1)}
              >
                {index + 1} {name}
              </Button>
            ) : (
              `${index + 1} ${name}`
            )}
          </li>
        ))}
      </ol>
      {renderStep()}
      {light && (
        <LightPaySheet
          incomeDayKey={light.dayKey}
          receivedCents={light.cents}
          arrivedOn={light.arrivedOn}
          onDone={() => {
            setLight(null);
            confirmStep();
          }}
          onClose={() => setLight(null)}
        />
      )}
      {missed && (
        <NotArrivedView
          day={missed}
          isOverlay
          onBack={() => setMissed(null)}
          onClose={() => {
            setMissed(null);
            onClose();
          }}
        />
      )}
      {placing && (
        <ConfirmSheet
          view={view?.day.dayKey === placing.pay.dayKey ? view : placing.view}
          stance={effectiveStance(planStance, placing.view.day.stanceOverride)}
          receivedCents={placing.pay.cents}
          isReceivedTyped={placing.isTyped}
          receivedHours={kept?.dayKey === placing.pay.dayKey ? kept.hours : ''}
          arrivedOn={placing.pay.arrivedOn}
          onConfirmed={confirmStep}
          onClose={() => setPlacing(null)}
        />
      )}
    </Subview>
  );
}

export default PaydayWalk;
