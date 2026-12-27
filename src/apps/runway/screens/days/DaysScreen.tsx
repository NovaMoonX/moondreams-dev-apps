import { useRef, useState } from 'react';
import { Banknote, CalendarDays } from 'lucide-react';

import EmptyCard from '@/components/EmptyCard';
import BackLink from '@/components/BackLink';
import FloatingAction from '@/components/FloatingAction';
import HelpTip from '@/components/HelpTip';
import { PillGroup } from '@/components/PillGroup';
import ScopeChip from '@/components/ScopeChip';
import SectionDivider from '@/components/SectionDivider';
import SwipeViews, { type SwipeViewsHandle } from '@/components/SwipeViews';
import ShowMoreButton from '@/components/ShowMoreButton';
import { useNow } from '@/hooks/useNow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { formatCents } from '@/utils/moneyUtils';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  COMING_DAYS_CAP,
  COMING_DAYS_PREVIEW,
  DAYS_CALENDAR_WORDS,
  DAYS_VIEWS,
  DAYS_WORDS,
  PROBLEM_WORDS,
  SETTLED_DAYS_PREVIEW,
} from '@apps/runway/constants';
import BillsDueSheet from '@apps/runway/components/BillsDueSheet';
import { useBillShorts } from '@apps/runway/hooks/useBillShorts';
import { useDueBillEntries } from '@apps/runway/hooks/useDueBillEntries';
import { useComingDraft } from '@apps/runway/hooks/useComingDraft';
import { useDueCostRows } from '@apps/runway/hooks/useDueCostRows';
import {
  describeDaysLine,
  isAnythingLate,
} from '@apps/runway/utils/lookaheadText';
import FixesSheet from '@apps/runway/components/FixesSheet';
import { HoldsThroughLine } from '@apps/runway/components/CoverageHeadline';
import IncomeDayCard from '@apps/runway/components/IncomeDayCard';
import { getMonthStart } from '@apps/runway/engine/closings';
import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import { getPayShortCents, getShownNote } from '@apps/runway/utils/paydaySteps';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { selectRecentFrom } from '@apps/runway/store/selectors/historySelectors';
import {
  getTailRange,
  listHistoryMonths,
} from '@apps/runway/utils/historyWindow';
import DaysCalendarView from '@apps/runway/screens/days/DaysCalendarView';
import EarlierDaysView from '@apps/runway/screens/days/EarlierDaysView';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import {
  RunwayPreviewContext,
  useRunwayUrlState,
} from '@apps/runway/useRunwayUrlState';
import ExpectedScreen from '@apps/runway/screens/days/ExpectedScreen';
import {
  selectRangeSides,
  selectStanceCushion,
} from '@apps/runway/store/selectors/lookaheadSelectors';
import {
  selectHasEverHadIncome,
  selectHistoryListedDays,
  selectIsDaysLoaded,
  selectIsHistoryReady,
  selectIsMovesLoaded,
  selectIsPlanItemsLoaded,
  selectIsRecordsReady,
  selectComingDays,
  selectListedDays,
  selectResolvedPlan,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getOneTimePayIds } from '@apps/runway/utils/payFrom';
import { describeRangeBasis } from '@apps/runway/utils/rangeText';
import { type ListedDay } from '@apps/runway/engine/depositDays';

const monthFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Runs of days in one calendar year, in order, since a row's badge shows only the month and day. */
const groupByYear = (days: ListedDay[]) =>
  days.reduce<{ year: number; days: ListedDay[] }[]>((groups, day) => {
    const year = new Date(day.on).getUTCFullYear();
    const last = groups.at(-1);
    if (last && last.year === year) {
      return [...groups.slice(0, -1), { year, days: [...last.days, day] }];
    }
    return [...groups, { year, days: [day] }];
  }, []);

// The titled first run leaves this year unsaid; a later divider is only its year, so it always says it.
const getGroupLabel = (title: string | null, year: number, thisYear: number) =>
  [title, title !== null && year === thisYear ? null : year]
    .filter((part) => part !== null)
    .join(' · ');

type DaysView = (typeof DAYS_VIEWS)[number];

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

function DaysScreen() {
  const today = todayAsUtcDate(useNow(60_000));
  const thisYear = new Date(today).getUTCFullYear();
  const isPlanLoaded = useAppSelector(selectIsPlanItemsLoaded);
  const isDaysLoaded = useAppSelector(selectIsDaysLoaded);
  const isLoaded = isPlanLoaded && isDaysLoaded;
  const hasIncome = useAppSelector(selectHasEverHadIncome);
  const { open: allDays, confirmed } = useAppSelector((state) =>
    selectListedDays(state, today),
  );
  const isLedgerReady = useAppSelector(
    (state) => selectIsMovesLoaded(state) && selectIsRecordsReady(state),
  );
  const lookahead = useDeferredLookahead(
    today,
    isLoaded && isLedgerReady && allDays.length > 0,
  );
  const cushion = useAppSelector((state) => selectStanceCushion(state, today));
  const rangeSides = useAppSelector((state) => selectRangeSides(state, today));
  const stance = useAppSelector(selectStance);
  const isPastSkip = (day: ListedDay) =>
    day.status === 'notArrived' && day.on < today;
  const comingDays = allDays.filter((day) => !isPastSkip(day));
  const recentEarlier = [...confirmed, ...allDays.filter(isPastSkip)].sort(
    (a, b) => b.on - a.on,
  );
  const recentFrom = useAppSelector(selectRecentFrom);
  const olderDays = useAppSelector((state) =>
    selectHistoryListedDays(state, today),
  );
  const isTailReady = useAppSelector(
    (state) =>
      recentFrom !== null &&
      selectIsHistoryReady(state, getTailRange(recentFrom).key),
  );
  // Just after a month turns the recent window holds few pays, so the newest older ones make up the last few.
  const earlier = [
    ...recentEarlier,
    ...(isTailReady
      ? olderDays
          .filter((day) => !recentEarlier.some((r) => r.dayKey === day.dayKey))
          .slice(0, Math.max(0, SETTLED_DAYS_PREVIEW - recentEarlier.length))
      : []),
  ];
  const days = comingDays.slice(0, COMING_DAYS_CAP);
  const plan = useAppSelector((state) => selectResolvedPlan(state, today));
  const oneTimeIds = getOneTimePayIds(plan);
  const openDays = useAppSelector((state) => state.runway.days);
  const changedKeys = new Set(
    openDays
      .filter((day) =>
        Object.values(day.override).some(
          (value) => value !== null && Object.keys(value).length > 0,
        ),
      )
      .map((day) => day.id),
  );
  const nextKey = days.find(
    (day) => day.status === 'coming' && !day.isOverdue,
  )?.dayKey;
  const nextDraft = useComingDraft(nextKey ?? null, today);
  const items = useAppSelector((state) => state.runway.items);
  const billFacts = useBillFillFacts(today, null);
  const comingPays = useAppSelector((state) => selectComingDays(state, today));
  const nextPayOn = days.find((day) => day.dayKey === nextKey)?.on;
  // Undefined until the draft is read, when the lines' own warnings stand in.
  const nextShortCents =
    nextDraft && nextPayOn !== undefined
      ? getPayShortCents(
          { payOn: nextPayOn, lines: nextDraft.draft.lines },
          new Set(
            items.flatMap((item) => (item.kind === 'bill' ? [item.id] : [])),
          ),
          comingPays,
          billFacts,
        )
      : undefined;
  const getTotalShort = (dayKey: string) =>
    dayKey === nextKey ? nextShortCents : undefined;
  const getPhrase = (day: ListedDay) => {
    if (oneTimeIds.has(day.payLineId)) return DAYS_WORDS.oneTime;
    if (changedKeys.has(day.dayKey)) return DAYS_WORDS.changed;
    // A usual pay says nothing; empty also keeps the weekday from standing in before the lookahead is read.
    const isNextWhole = nextDraft?.draft.lines.every(
      (line) => getShownNote(line, today, false) !== 'short',
    );
    return lookahead && day.dayKey === nextKey && !isAnyLate && isNextWhole
      ? DAYS_WORDS.nextAllSet
      : '';
  };
  const cushionParts = cushion
    ? [
        cushion.sourceCount > 0 && plural(cushion.sourceCount, 'source'),
        cushion.billCount > 0 && plural(cushion.billCount, 'bill'),
      ].filter(Boolean)
    : [];
  const {
    openDay,
    daysMonth,
    showDaysMonth,
    daysView,
    showDaysView,
    addRequest,
    clearAdd,
    showOnPlan,
    openFixes,
  } = useRunwayUrlState();
  const isCalendar = daysView === 'calendar';
  const { isHidden } = useValuesHidden();
  const dueBills = useDueBillEntries(lookahead, today);
  const billShorts = useBillShorts(today, lookahead, dueBills);
  const lateCostNames = useDueCostRows(lookahead, today).flatMap((row) =>
    row.entry.isOverdue ? [row.entry.costName] : [],
  );
  const dueText = describeDaysLine(
    lookahead,
    dueBills,
    billShorts,
    isHidden,
    lateCostNames,
  );
  const isAnyLate = isAnythingLate(lookahead);
  const [isDueOpen, setIsDueOpen] = useState(false);
  const getShorts = (dayKey: string) =>
    (lookahead?.problems ?? []).flatMap((problem) =>
      problem.kind === 'short' && problem.dayKey === dayKey
        ? [{ name: problem.name, shortBy: problem.shortBy }]
        : [],
    );
  const startDate = useAppSelector(
    (state) => state.runway.plan?.startDate ?? null,
  );
  const monthOptions =
    recentFrom === null
      ? []
      : listHistoryMonths(startDate, recentFrom)
          .slice(0, 120)
          .map((month) => ({
            value: month,
            label: monthFormat.format(getMonthStart(month)),
          }));
  const earlierMonth =
    !isCalendar &&
    daysMonth !== null &&
    monthOptions.some((o) => o.value === daysMonth)
      ? daysMonth
      : null;
  const [isExpanded, setIsExpanded] = useState(false);
  const [isSettledExpanded, setIsSettledExpanded] = useState(false);
  const [formKey, setFormKey] = useState<number | null>(null);

  const hasFold = days.length > COMING_DAYS_PREVIEW + 3;
  const visibleDays =
    hasFold && !isExpanded ? days.slice(0, COMING_DAYS_PREVIEW) : days;

  const hasSettledFold = earlier.length > SETTLED_DAYS_PREVIEW;
  const visibleSettled =
    hasSettledFold && !isSettledExpanded
      ? earlier.slice(0, SETTLED_DAYS_PREVIEW)
      : earlier;

  const swipeRef = useRef<SwipeViewsHandle<DaysView>>(null);

  const getMonthChip = (view: DaysView) =>
    isLoaded && view === 'list' && monthOptions.length > 0 ? (
      <ScopeChip
        label={
          earlierMonth === null
            ? DAYS_WORDS.earlierMonths
            : monthFormat.format(getMonthStart(earlierMonth))
        }
        title={DAYS_WORDS.earlierMonths}
      >
        {(close) => (
          <PillGroup
            label={DAYS_WORDS.earlierMonths}
            options={monthOptions}
            value={earlierMonth}
            onChange={(value) => {
              showDaysMonth(value);
              close();
            }}
          />
        )}
      </ScopeChip>
    ) : null;

  const getBody = (view: DaysView) => {
    if (earlierMonth !== null) {
      return <EarlierDaysView key={earlierMonth} month={earlierMonth} />;
    }
    if (!isLoaded) {
      return (
        <p className='text-muted-foreground text-sm'>
          Getting your income days.
        </p>
      );
    }
    if (days.length === 0 && earlier.length === 0) {
      return (
        <EmptyCard icon={<CalendarDays className='h-5 w-5' />}>
          No income days yet
        </EmptyCard>
      );
    }
    if (view === 'calendar') {
      return (
        <DaysCalendarView
          today={today}
          getShorts={getShorts}
          getTotalShort={getTotalShort}
        />
      );
    }
    return (
      <div className='space-y-4'>
        {days.length === 0 ? (
          <p className='text-muted-foreground text-sm'>
            No income days are coming up.
          </p>
        ) : (
          <div className='space-y-2'>
            {groupByYear(visibleDays).map((group, index) => (
              <div key={group.days[0].dayKey} className='space-y-2'>
                <SectionDivider
                  label={getGroupLabel(
                    index === 0 ? DAYS_WORDS.coming : null,
                    group.year,
                    thisYear,
                  )}
                />
                <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                  {group.days.map((day) => (
                    <IncomeDayCard
                      key={day.dayKey}
                      day={day}
                      shorts={getShorts(day.dayKey)}
                      totalShort={getTotalShort(day.dayKey)}
                      phrase={getPhrase(day)}
                      onOpen={() => openDay(day.dayKey)}
                    />
                  ))}
                </ul>
              </div>
            ))}
            {hasFold && (
              <ShowMoreButton
                isOpen={isExpanded}
                onClick={() => setIsExpanded((open) => !open)}
              >
                {isExpanded
                  ? 'Show fewer'
                  : `Show ${days.length - COMING_DAYS_PREVIEW} more`}
              </ShowMoreButton>
            )}
            {comingDays.length > COMING_DAYS_CAP && (
              <p className='text-muted-foreground text-sm'>
                Showing the next {COMING_DAYS_CAP} of {comingDays.length} income
                days. Later ones appear as these pass.
              </p>
            )}
          </div>
        )}
        {earlier.length > 0 && (
          <div className='space-y-2'>
            {groupByYear(visibleSettled).map((group, index) => (
              <div key={group.days[0].dayKey} className='space-y-2'>
                <SectionDivider
                  label={getGroupLabel(
                    index === 0 ? DAYS_WORDS.earlier : null,
                    group.year,
                    thisYear,
                  )}
                />
                <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                  {group.days.map((day) => (
                    <IncomeDayCard
                      key={day.dayKey}
                      day={day}
                      isConfirmedShown={false}
                      listedPays={earlier}
                      onOpen={() => openDay(day.dayKey)}
                    />
                  ))}
                </ul>
              </div>
            ))}
            {hasSettledFold && (
              <ShowMoreButton
                isOpen={isSettledExpanded}
                onClick={() => setIsSettledExpanded((open) => !open)}
              >
                {isSettledExpanded
                  ? 'Show fewer'
                  : DAYS_WORDS.seeAll(earlier.length)}
              </ShowMoreButton>
            )}
          </div>
        )}
      </div>
    );
  };

  const hasDays = isLoaded && (days.length > 0 || earlier.length > 0);
  const canSwipe = hasDays && earlierMonth === null;

  const renderView = (view: DaysView) => (
    <>
      <div className='flex min-h-10 items-center justify-between gap-2'>
        <div className='min-w-0 flex-1'>
          {earlierMonth !== null && (
            <BackLink
              label={DAYS_WORDS.backToRecent}
              onBack={() => showDaysMonth(null)}
            />
          )}
          {earlierMonth === null &&
            lookahead &&
            (days.length > 0 || dueText) && (
              <HoldsThroughLine
                billShorts={billShorts}
                due={
                  dueText && {
                    ...dueText,
                    onOpen: () => {
                      if ('isFixes' in dueText) return void openFixes();
                      if (dueText.claimedId === null) return setIsDueOpen(true);
                      void showOnPlan('bills', {
                        itemId: dueText.claimedId,
                      });
                    },
                  }
                }
                lookahead={lookahead}
                today={today}
                help={
                  (cushion || rangeSides.income || rangeSides.expense) && (
                    <HelpTip title={PROBLEM_WORDS.stanceTitle}>
                      {cushion && (
                        <p>
                          Conservative planning is holding back{' '}
                          <MaskedText>{formatCents(cushion.cents)}</MaskedText>
                          {cushionParts.length > 0 &&
                            ` across ${cushionParts.join(' and ')}`}
                          .
                        </p>
                      )}
                      {(rangeSides.income || rangeSides.expense) && (
                        <p>{describeRangeBasis(stance, rangeSides)}</p>
                      )}
                    </HelpTip>
                  )
                }
              />
            )}
        </div>
        {getMonthChip(view)}
      </div>
      {getBody(view)}
    </>
  );

  return (
    <div className='space-y-4'>
      <SwipeViews
        ref={swipeRef}
        views={DAYS_VIEWS}
        current={daysView}
        onShow={showDaysView}
        isPaused={() => !canSwipe}
        className='space-y-4'
        bodyClassName='space-y-4'
        header={
          canSwipe && (
            <PillGroup
              label={DAYS_CALENDAR_WORDS.viewLabel}
              options={DAYS_VIEWS.map((value) => ({
                value,
                label: DAYS_CALENDAR_WORDS[value],
              }))}
              value={daysView}
              isThin
              onChange={(view) => swipeRef.current?.show(view)}
            />
          )
        }
        renderPeek={(view) => (
          <RunwayPreviewContext.Provider value>
            {renderView(view)}
          </RunwayPreviewContext.Provider>
        )}
      >
        {renderView(daysView)}
      </SwipeViews>
      {isDueOpen && <BillsDueSheet onClose={() => setIsDueOpen(false)} />}
      <FixesSheet lookahead={lookahead} />
      {hasIncome && earlierMonth === null && (
        <FloatingAction
          label={DAYS_WORDS.addExpected}
          icon={<Banknote className='h-5 w-5' aria-hidden='true' />}
          onClick={() => setFormKey((current) => (current ?? 0) + 1)}
        />
      )}
      {(formKey !== null ||
        addRequest === 'expense' ||
        addRequest === 'expectedIncome') && (
        <ExpectedScreen
          key={formKey ?? 'requested'}
          initialKind={
            formKey !== null
              ? null
              : addRequest === 'expense'
                ? 'expense'
                : 'income'
          }
          onClose={() => {
            setFormKey(null);
            clearAdd();
          }}
        />
      )}
    </div>
  );
}

export default DaysScreen;
