import { useState } from 'react';
import { FileText, Lock, Pencil } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';

import PlanShareNote from '@apps/runway/components/PlanShareNote';
import { selectUnmatchedPayDayKey } from '@apps/runway/utils/savedPreview';
import {
  DepositFound,
  UnlinkDepositRow,
} from '@apps/runway/components/DepositFound';
import EmptyCard from '@/components/EmptyCard';
import HelpTip from '@/components/HelpTip';
import FoldedSection from '@/components/FoldedSection';
import SectionDivider from '@/components/SectionDivider';
import { Button } from '@moondreamsdev/dreamer-ui/components';

import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { MaskedText } from '@apps/runway/components/MaskedText';
import CoverageHeadline from '@apps/runway/components/CoverageHeadline';
import DueNow from '@apps/runway/components/DueNow';
import DuePaid from '@apps/runway/components/DuePaid';
import { useDueNow } from '@apps/runway/hooks/useDueNow';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import RecordLineRow from '@apps/runway/components/RecordLineRow';
import {
  CONFIRM_WORDS,
  CORRECT_WORDS,
  DAYS_WORDS,
  ITEM_SHEET_R2_WORDS,
  PAYDAY_WORDS,
  RECORD_WORDS,
} from '@apps/runway/constants';
import { selectRecentFrom } from '@apps/runway/store/selectors/historySelectors';
import CorrectSheet from '@apps/runway/screens/days/CorrectSheet';
import ChecklistScreen from '@apps/runway/screens/days/ChecklistScreen';
import PayDebug from '@apps/runway/screens/days/payday/PayDebug';
import { usePayDays } from '@apps/runway/screens/days/payday/usePayDays';
import WeeklyShare from '@apps/runway/screens/days/payday/WeeklyShare';
import { getDueNowPlace, getLeftStep } from '@apps/runway/utils/paydaySteps';
import RecordScreen from '@apps/runway/screens/days/RecordScreen';
import {
  selectEffectiveSplit,
  selectIsDayCorrectable,
  selectProposedRecord,
  selectIsDayRecordsReady,
} from '@apps/runway/store/selectors/runwaySelectors';
import { type ListedDay } from '@apps/runway/engine/depositDays';

const monthName = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  timeZone: 'UTC',
});

const describeBoundary = (recentFrom: number) =>
  new Date(recentFrom).getUTCDate() === 1
    ? monthName.format(recentFrom)
    : formatDateOrdinalUTC(recentFrom);

interface ConfirmedDayViewProps {
  day: ListedDay;
  onWalk: () => void;
}

/** A confirmed day: what arrived, where it went, and a door to what was planned against it. */
function ConfirmedDayView({ day, onWalk }: ConfirmedDayViewProps) {
  const { today, days, allDays, nextPayOn } = usePayDays(day.dayKey);
  const lookahead = useDeferredLookahead(today, true);
  const { isLivedOn, isHolder } = getDueNowPlace(day.dayKey, allDays);
  // Only the pay being lived on asks for what is due now.
  const dueNow = useDueNow(days, isLivedOn ? lookahead : null, today);
  const carded = isLivedOn ? dueNow.carded : [];
  const hasPaidToday =
    dueNow.paidToday.bills.length + dueNow.paidToday.costs.length > 0;
  const leftStep = useAppSelector((state) =>
    getLeftStep(state.runway.plan?.paydaySteps ?? null, day.dayKey),
  );
  const isMonthly = useAppSelector((state) =>
    state.runway.versions.some(
      (version) =>
        version.kind === 'payLine' &&
        version.itemId === day.payLineId &&
        version.payload.schedule.kind === 'monthly',
    ),
  );
  const recentFrom = useAppSelector(selectRecentFrom);
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const isReady = useAppSelector((state) =>
    selectIsDayRecordsReady(state, day.dayKey),
  );
  const isCorrectable = useAppSelector((state) =>
    selectIsDayCorrectable(state, day.dayKey),
  );
  const [isCorrecting, setIsCorrecting] = useState(false);
  const isPayUnmatched = useAppSelector(
    (state) => selectUnmatchedPayDayKey(state, today) === day.dayKey,
  );
  const record = useAppSelector((state) =>
    selectEffectiveSplit(state, day.dayKey),
  );
  const title = day.sourceName ?? day.payLineName;
  const expectedCents = useAppSelector(
    (state) =>
      selectProposedRecord(state, day.dayKey)?.payload.expectedCents ?? null,
  );
  const items = useAppSelector((state) => state.runway.items);
  const billIds = new Set(
    items.filter((item) => item.kind === 'bill').map((item) => item.id),
  );

  const getBody = () => {
    if (!isReady) {
      return <p className='text-muted-foreground text-sm'>Getting this day.</p>;
    }
    if (!record) {
      return (
        <EmptyCard icon={<FileText className='h-5 w-5' />}>
          {CONFIRM_WORDS.missingRecords}
        </EmptyCard>
      );
    }
    const { freeToSpendCents, lines } = record;
    const funded = lines.filter((line) => line.shortBy === 0);
    const unfunded = lines.filter((line) => line.shortBy > 0);
    const dayLeft = <CoverageHeadline freeCents={freeToSpendCents} />;
    const fundedList = (
      <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
        {funded.map((line) => (
          <RecordLineRow key={line.lineId} line={line} />
        ))}
      </ul>
    );
    const wantCents = lines
      .filter(
        (line) =>
          line.tier === 'want' && !line.costId && !billIds.has(line.itemId),
      )
      .reduce((sum, line) => sum + line.cents, 0);
    const wentTo = (
      <div className='space-y-3'>
        {funded.length > 0 && fundedList}
        {dayLeft}
        {unfunded.length > 0 && (
          <div className='space-y-2'>
            <SectionDivider
              label={
                expectedCents !== null && record.arrivedCents >= expectedCents
                  ? RECORD_WORDS.planNeededMore
                  : RECORD_WORDS.shortHeading
              }
            />
            <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
              {unfunded.map((line) => (
                <RecordLineRow
                  key={line.lineId}
                  line={line}
                  isBill={billIds.has(line.itemId)}
                  isShortSaidAbove
                />
              ))}
            </ul>
          </div>
        )}
      </div>
    );
    return (
      <div className='space-y-4'>
        <PlanShareNote isUnmatched={isPayUnmatched} />
        {isCorrectable && (
          <>
            <ChecklistScreen
              day={day}
              part='todo'
              nextPayOn={nextPayOn}
              heading={PAYDAY_WORDS.stillToDo}
              isHeaded
              carded={carded}
              dueCount={isLivedOn ? dueNow.count : 0}
              paidToday={
                isHolder && hasPaidToday ? (
                  <DuePaid paid={dueNow.paidToday} today={today} />
                ) : null
              }
              due={
                !isHolder || dueNow.count === 0 ? null : (
                  <DueNow due={dueNow} today={today} />
                )
              }
            />
            <ChecklistScreen
              day={day}
              part='coming'
              nextPayOn={nextPayOn}
              heading={PAYDAY_WORDS.comingTitle}
              carded={carded}
            />
          </>
        )}
        {isMonthly && (
          <WeeklyShare
            payOn={day.on}
            nextOn={nextPayOn}
            freeCents={freeToSpendCents}
            wantCents={wantCents}
          />
        )}
        {lines.length === 0 ? (
          <EmptyCard icon={<FileText className='h-5 w-5' />}>
            Nothing was set to be funded from this day.
          </EmptyCard>
        ) : isCorrectable ? (
          <FoldedSection label={PAYDAY_WORDS.whereItWent} count={lines.length}>
            {wentTo}
          </FoldedSection>
        ) : (
          <div className='space-y-2'>
            <SectionDivider label={ITEM_SHEET_R2_WORDS.setAsideHeading} />
            {wentTo}
          </div>
        )}
        <ActionGroup isRoomy>
          <ActionRow
            isGrouped
            isRoomy
            hasChevron
            icon={<FileText />}
            label={CONFIRM_WORDS.recordDoor}
            onClick={() => setIsRecordOpen(true)}
          />
          {isCorrectable && (
            <ActionRow
              isGrouped
              isRoomy
              hasChevron
              icon={<Pencil />}
              label={CORRECT_WORDS.door}
              onClick={() => setIsCorrecting(true)}
            />
          )}
          <UnlinkDepositRow dayKey={day.dayKey} dayOn={day.on} />
        </ActionGroup>
        <PayDebug dayKey={day.dayKey} />
        {isCorrectable && leftStep !== null && (
          <div className='bg-background border-border sticky bottom-0 z-10 -mx-(--subview-pad) -mb-(--subview-pad) border-t px-(--subview-pad) pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]'>
            <Button type='button' className='min-h-11 w-full' onClick={onWalk}>
              {PAYDAY_WORDS.resume}
            </Button>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <div className='space-y-4'>
        <div className='border-border bg-accent rounded-2xl border p-4'>
          <p className='text-muted-foreground text-sm font-medium break-words'>
            {day.sourceName ? `${title}, ${day.payLineName}` : title}
          </p>
          {record && (
            <p className='text-4xl font-semibold tracking-tight tabular-nums'>
              <MaskedText>{formatCents(record.arrivedCents)}</MaskedText>
            </p>
          )}
          <p className='text-muted-foreground text-sm'>
            {[
              CONFIRM_WORDS.confirmed,
              day.arrivedOn !== null
                ? `came in ${formatDateOrdinalUTC(day.arrivedOn)}`
                : null,
              record?.kind === 'correction'
                ? CORRECT_WORDS.corrected.toLowerCase()
                : null,
            ]
              .filter(Boolean)
              .join(', ')}
          </p>
        </div>
        <DepositFound
          dayKey={day.dayKey}
          confirmedCents={record?.arrivedCents ?? null}
          plannedCents={null}
          onCorrect={
            isCorrectable && record ? () => setIsCorrecting(true) : null
          }
        />
        {!isCorrectable && recentFrom !== null && (
          <p className='text-muted-foreground flex items-center gap-1.5 text-sm'>
            <Lock className='h-3.5 w-3.5 shrink-0' aria-hidden='true' />
            {DAYS_WORDS.readOnlyNote(describeBoundary(recentFrom))}
            <HelpTip
              title={DAYS_WORDS.readOnlyNote(describeBoundary(recentFrom))}
            >
              {DAYS_WORDS.readOnlyHelp(describeBoundary(recentFrom))}
            </HelpTip>
          </p>
        )}
        {getBody()}
      </div>
      {isCorrecting && isCorrectable && record && (
        <CorrectSheet
          key={record.recordId}
          dayKey={day.dayKey}
          base={record}
          onClose={() => setIsCorrecting(false)}
        />
      )}
      {isRecordOpen && (
        <RecordScreen
          dayKey={day.dayKey}
          onClose={() => setIsRecordOpen(false)}
        />
      )}
    </>
  );
}

export default ConfirmedDayView;
