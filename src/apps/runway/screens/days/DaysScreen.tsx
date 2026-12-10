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
import { HoldsThroughLine } from '@apps/runway/components/CoverageHeadline';
import IncomeDayCard from '@apps/runway/components/IncomeDayCard';
import { getMonthStart } from '@apps/runway/engine/closings';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { selectRecentFrom } from '@apps/runway/store/selectors/historySelectors';
import { listHistoryMonths } from '@apps/runway/utils/historyWindow';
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
  selectIsDaysLoaded,
  selectIsMovesLoaded,
  selectIsPlanItemsLoaded,
  selectIsRecordsReady,
  selectListedDays,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import { describeRangeBasis } from '@apps/runway/utils/rangeText';
import { type ListedDay } from '@apps/runway/engine/depositDays';

const monthFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Runs of days in one calendar year, in order; a run outside `thisYear` is headed by its year, since a row's badge shows only the month and day. */
const groupByYear = (days: ListedDay[], thisYear: number) =>
  days.reduce<{ year: number | null; days: ListedDay[] }[]>((groups, day) => {
    const dayYear = new Date(day.on).getUTCFullYear();
    const year = dayYear === thisYear ? null : dayYear;
    const last = groups.at(-1);
    if (last && last.year === year) {
      return [...groups.slice(0, -1), { year, days: [...last.days, day] }];
    }
    return [...groups, { year, days: [day] }];
  }, []);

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
  const days = allDays.slice(0, COMING_DAYS_CAP);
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
  } = useRunwayUrlState();
  const isCalendar = daysView === 'calendar';
  const getShorts = (dayKey: string) =>
    (lookahead?.problems ?? []).flatMap((problem) =>
      problem.kind === 'short' && problem.dayKey === dayKey
        ? [{ name: problem.name, shortBy: problem.shortBy }]
        : [],
    );
  const recentFrom = useAppSelector(selectRecentFrom);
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

  const hasSettledFold = confirmed.length > SETTLED_DAYS_PREVIEW + 3;
  const visibleSettled =
    hasSettledFold && !isSettledExpanded
      ? confirmed.slice(0, SETTLED_DAYS_PREVIEW)
      : confirmed;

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
    if (days.length === 0 && confirmed.length === 0) {
      return (
        <EmptyCard icon={<CalendarDays className='h-5 w-5' />}>
          Your coming income days will be listed here once you add an income
          source.
        </EmptyCard>
      );
    }
    if (view === 'calendar') {
      return <DaysCalendarView today={today} getShorts={getShorts} />;
    }
    return (
      <div className='space-y-4'>
        {days.length === 0 ? (
          <p className='text-muted-foreground text-sm'>
            No income days are coming up.
          </p>
        ) : (
          <div className='space-y-2'>
            {groupByYear(visibleDays, thisYear).map((group) => (
              <div key={group.days[0].dayKey} className='space-y-2'>
                {group.year !== null && (
                  <SectionDivider label={String(group.year)} />
                )}
                <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                  {group.days.map((day) => (
                    <IncomeDayCard
                      key={day.dayKey}
                      day={day}
                      shorts={getShorts(day.dayKey)}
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
            {allDays.length > COMING_DAYS_CAP && (
              <p className='text-muted-foreground text-sm'>
                Showing the next {COMING_DAYS_CAP} of {allDays.length} income
                days. Later ones appear as these pass.
              </p>
            )}
          </div>
        )}
        {confirmed.length > 0 && (
          <div className='space-y-2'>
            {groupByYear(visibleSettled, thisYear).map((group, index) => (
              <div key={group.days[0].dayKey} className='space-y-2'>
                <SectionDivider
                  label={[
                    index === 0 && DAYS_WORDS.confirmed,
                    group.year !== null && String(group.year),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                />
                <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                  {group.days.map((day) => (
                    <IncomeDayCard
                      key={day.dayKey}
                      day={day}
                      isConfirmedShown={false}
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
                  : `Show ${confirmed.length - SETTLED_DAYS_PREVIEW} earlier`}
              </ShowMoreButton>
            )}
          </div>
        )}
      </div>
    );
  };

  const hasDays = isLoaded && (days.length > 0 || confirmed.length > 0);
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
          {earlierMonth === null && lookahead && days.length > 0 && (
            <HoldsThroughLine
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
