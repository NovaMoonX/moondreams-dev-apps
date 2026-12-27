import { useState } from 'react';
import {
  ChevronRight,
  CircleCheck,
  Loader,
  Target,
  TriangleAlert,
} from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import EmptyCard from '@/components/EmptyCard';
import NewGroupRow from '@apps/runway/components/NewGroupRow';
import StoppedHoldingList from '@apps/runway/components/StoppedHoldingList';
import FloatingAction from '@/components/FloatingAction';
import SearchInput from '@/components/SearchInput';
import SectionDivider from '@/components/SectionDivider';
import SectionHeader from '@/components/SectionHeader';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC, formatNearDayUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  BILL_WORDS,
  GOAL_TRACK_WORDS,
  GROUP_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
} from '@apps/runway/constants';
import HorizonNudge from '@apps/runway/components/HorizonNudge';
import GoalRow from '@apps/runway/components/GoalRow';
import GroupHeading from '@apps/runway/components/GroupHeading';
import GroupSheet from '@apps/runway/forms/GroupSheet';
import {
  useGroupFigures,
  useNotBegunIds,
} from '@apps/runway/hooks/useGroupFigures';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { useGoalPaces } from '@apps/runway/hooks/useGoalPaces';
import { isSavingFor } from '@apps/runway/engine/pace';
import { RangeBasisNote } from '@apps/runway/components/RangeNote';
import GoalForm from '@apps/runway/forms/GoalForm';
import {
  selectComingDays,
  selectHeldByItem,
  selectGoals,
  selectIsMovesLoaded,
  selectIsPlanItemsLoaded,
  selectIsRecordsReady,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import PlanBulkActions, {
  PlanSelectHeader,
} from '@apps/runway/components/PlanBulkActions';
import PlanTotal from '@apps/runway/components/PlanTotal';
import { usePlanSelection } from '@apps/runway/hooks/usePlanSelection';
import {
  isCountedAt,
  usePriorityDial,
} from '@apps/runway/hooks/usePriorityDial';
import { useGoalsSaved } from '@apps/runway/hooks/useGoalsSaved';
import { describePlanTotal } from '@apps/runway/utils/billText';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import { useShortItems } from '@apps/runway/hooks/useShortItems';
import { revealItem } from '@apps/runway/utils/revealItem';

function GoalsScreen() {
  const today = todayAsUtcDate(useNow(60_000));
  const shortById = new Map(
    useShortItems(today).map((short) => [short.itemId, short]),
  );
  const isLoaded = useAppSelector(
    (state) =>
      selectIsPlanItemsLoaded(state) &&
      selectIsMovesLoaded(state) &&
      selectIsRecordsReady(state),
  );
  const goals = useAppSelector((state) => selectGoals(state, today));
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const stance = useAppSelector(selectStance);
  const heldByItem = useAppSelector(selectHeldByItem);
  const { dial } = usePriorityDial();
  const paces = useGoalPaces(today);
  const { savedCents, targetCents, hasTargets } = useGoalsSaved(today);
  const totalFigure = describePlanTotal(
    { kind: 'saved', savedCents, targetCents },
    dial,
    hasTargets,
  );
  const {
    addRequest,
    clearAdd,
    openItem,
    openItemAt,
    closeOpenItem,
    showPlanSection,
  } = useRunwayUrlState();
  const [formKey, setFormKey] = useState<number | null>(null);
  const isRequested = addRequest === 'goal';
  const [query, setQuery] = useState('');
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const figuresByGroup = useGroupFigures(today, dial);
  const { isHidden } = useValuesHidden();

  const selection = usePlanSelection(
    'goals',
    goals.map(({ item }) => item.id),
  );
  const isSelecting = selection.isActive;
  const hasRangedIncome = comingDays.some(
    (day) => day.amount.lowCents !== day.amount.highCents,
  );
  const hasSearch = goals.length >= RUNWAY_SEARCH_THRESHOLD;
  const needle = hasSearch ? query.trim().toLowerCase() : '';
  const trackedGoals = paces.filter(({ track }) => track !== null);
  const behindGoals = trackedGoals.filter(({ track }) => track === 'behind');
  const getSavedCents = ({ item, payload }: (typeof paces)[number]) =>
    Math.min(Math.max(0, heldByItem[item.id] ?? 0), payload.targetCents);
  const visible = paces
    .filter(({ payload }) =>
      `${payload.name} ${payload.targetDate === null ? '' : formatDateOrdinalUTC(payload.targetDate)}`
        .toLowerCase()
        .includes(needle),
    )
    .sort(
      (a, b) =>
        getSavedCents(b) - getSavedCents(a) ||
        b.payload.targetCents - a.payload.targetCents,
    );

  const startsOnById = new Map(
    goals.map(({ item, version }) => [item.id, version.effectiveFrom]),
  );
  const getStartsOn = (id: string) => startsOnById.get(id) ?? 0;
  const notBegun = useNotBegunIds(today);
  const isLater = ({ item }: (typeof visible)[number]) => notBegun.has(item.id);
  const getShelf = (row: (typeof visible)[number]) => {
    if (isLater(row)) return 'later';
    if (row.pace.isComplete) return 'completed';
    if (!isSavingFor(row.payload)) return 'idle';
    return 'live';
  };
  const isLive = (row: (typeof visible)[number]) => getShelf(row) === 'live';
  const later = visible
    .filter(isLater)
    .sort((a, b) => getStartsOn(a.item.id) - getStartsOn(b.item.id));
  const idle = visible.filter((row) => getShelf(row) === 'idle');
  const completed = visible.filter((row) => getShelf(row) === 'completed');
  const groupIds = new Set(figuresByGroup.map(({ id }) => id));
  const getGroupSaved = (groupId: string) => {
    const inGroup = paces.filter(
      (row) => row.payload.groupId === groupId && !isLater(row),
    );
    const live = inGroup.filter(isLive);
    return (live.length > 0 ? live : inGroup).reduce(
      (sum, row) => ({
        hasLive: live.length > 0,
        savedCents: sum.savedCents + getSavedCents(row),
        targetCents: sum.targetCents + row.payload.targetCents,
      }),
      { hasLive: live.length > 0, savedCents: 0, targetCents: 0 },
    );
  };
  const sections = figuresByGroup
    .map((figures) => ({
      figures,
      saved: getGroupSaved(figures.id),
      rows: visible.filter(
        (row) => row.payload.groupId === figures.id && isLive(row),
      ),
    }))
    .filter(
      ({ figures, rows }) =>
        rows.length > 0 ||
        (!isSelecting &&
          needle === '' &&
          paces.some((row) => row.payload.groupId === figures.id)),
    )
    .sort(
      (a, b) =>
        Number(b.saved.hasLive) - Number(a.saved.hasLive) ||
        b.saved.savedCents - a.saved.savedCents ||
        b.saved.targetCents - a.saved.targetCents,
    );
  const ungrouped = visible.filter(
    (row) =>
      isLive(row) &&
      (row.payload.groupId === null || !groupIds.has(row.payload.groupId)),
  );
  const shelves = [
    { key: 'idle', label: GROUP_WORDS.goalsIdle, rows: idle },
    { key: 'later', label: GROUP_WORDS.startingLater, rows: later },
    { key: 'completed', label: GROUP_WORDS.goalsCompleted, rows: completed },
  ].filter(({ rows }) => rows.length > 0);

  const getStartsLine = (id: string) => {
    const startsOn = startsOnById.get(id) ?? null;
    return startsOn !== null && startsOn > today
      ? BILL_WORDS.startsOn(
          formatNearDayUTC(startsOn, today, formatDateOrdinalUTC),
        )
      : null;
  };

  const getList = (rows: typeof visible) => (
    <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
      {rows.map(({ item, payload, pace, paceDial }) => (
        <GoalRow
          key={item.id}
          hasKeptInMark
          short={shortById.get(item.id)}
          goalId={item.id}
          goal={payload}
          pace={pace}
          paceDial={paceDial}
          heldCents={heldByItem[item.id] ?? 0}
          startsLine={getStartsLine(item.id)}
          request={openItem?.itemId === item.id ? openItem : null}
          onRequestDone={() => {
            const returnTo = openItem?.returnTo ?? null;
            closeOpenItem();
            if (returnTo !== null) void showPlanSection(returnTo);
          }}
          today={today}
          isFaded={!isCountedAt(payload.priority, dial)}
          select={
            isSelecting
              ? {
                  checked: selection.ids.has(item.id),
                  onChange: () => selection.toggle([item.id]),
                }
              : undefined
          }
          onHold={() => selection.begin([item.id])}
        />
      ))}
    </ul>
  );

  const getBody = () => {
    if (!isLoaded) {
      return (
        <Loader
          className='text-muted-foreground h-5 w-5 animate-spin'
          role='status'
          aria-label='Loading'
        />
      );
    }
    if (goals.length === 0) {
      return (
        <EmptyCard icon={<Target className='h-5 w-5' />}>
          Save toward a trip or a new laptop.
        </EmptyCard>
      );
    }
    return (
      <div className='space-y-3'>
        {isHidden &&
          (behindGoals.length > 0 ||
            goals.some(({ item }) => shortById.has(item.id))) && (
            <NeedsALookRow />
          )}
        {trackedGoals.length > 0 &&
          !isSelecting &&
          !isHidden &&
          (behindGoals.length === 0 ? (
            <div className='flex min-h-10 items-center gap-1'>
              <CircleCheck
                className='text-success h-4 w-4 shrink-0'
                aria-hidden='true'
              />
              <p className='text-sm font-medium'>
                {GOAL_TRACK_WORDS.allOnTrack}
              </p>
            </div>
          ) : (
            <Button
              type='button'
              variant='tertiary'
              className='h-auto min-h-10 w-full items-center justify-start gap-1.5 px-0! py-1 text-left text-sm font-medium whitespace-normal text-(--runway-warning-ink)!'
              aria-label={`${GOAL_TRACK_WORDS.behind(
                behindGoals.map(({ payload }) => payload.name),
              )}. ${GOAL_TRACK_WORDS.openBehind}`}
              onClick={() => {
                const first = behindGoals[0].item.id;
                revealItem(first);
                void openItemAt(first, 'amount');
              }}
            >
              <TriangleAlert className='h-4 w-4 shrink-0' aria-hidden='true' />
              <span className='min-w-0 flex-1'>
                {GOAL_TRACK_WORDS.behind(
                  behindGoals.map(({ payload }) => payload.name),
                )}
              </span>
              <ChevronRight className='h-4 w-4 shrink-0' aria-hidden='true' />
            </Button>
          ))}
        {hasSearch && (
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder='Search goals'
          />
        )}
        {visible.length === 0 ? (
          <p className='text-muted-foreground text-sm'>No goal matches that.</p>
        ) : (
          <>
            {sections.map(({ figures, saved, rows }) => (
              <div key={figures.id} className='space-y-2'>
                <GroupHeading
                  figures={figures}
                  kind='goals'
                  saved={saved}
                  onOpen={() => setOpenGroupId(figures.id)}
                  select={
                    isSelecting
                      ? {
                          ticked: rows.filter(({ item }) =>
                            selection.ids.has(item.id),
                          ).length,
                          total: rows.length,
                          onToggle: () =>
                            selection.toggle(rows.map(({ item }) => item.id)),
                        }
                      : undefined
                  }
                  onHold={() =>
                    selection.begin(rows.map(({ item }) => item.id))
                  }
                />
                {rows.length > 0 && getList(rows)}
              </div>
            ))}
            {ungrouped.length > 0 && (
              <div className='space-y-2'>
                {sections.length > 0 && (
                  <SectionDivider label={GROUP_WORDS.ungroupedGoals} />
                )}
                {getList(ungrouped)}
              </div>
            )}
            {shelves.map(({ key, label, rows }) => (
              <div key={key} className='space-y-2'>
                <SectionDivider label={label} />
                {getList(rows)}
              </div>
            ))}
          </>
        )}
      </div>
    );
  };

  return (
    <div className='space-y-4'>
      {isSelecting ? (
        <PlanSelectHeader
          view='goals'
          tickedIds={selection.ticked}
          allIds={visible.map(({ item }) => item.id)}
          onToggle={selection.toggle}
          onDone={selection.exit}
        />
      ) : (
        <SectionHeader
          title='Goals'
          action={
            isLoaded && totalFigure ? (
              <PlanTotal
                figure={totalFigure}
                dial={dial}
                helpTitle={GROUP_WORDS.goalsHelpTitle}
                help={
                  <div className='space-y-2'>
                    <p>
                      <MaskedText>
                        {GROUP_WORDS.savingToward(formatCents(targetCents))}
                      </MaskedText>
                    </p>
                    {hasRangedIncome && (
                      <RangeBasisNote stance={stance} side='income' />
                    )}
                  </div>
                }
              />
            ) : undefined
          }
        />
      )}
      {isLoaded && behindGoals.length === 0 && !isSelecting && <HorizonNudge />}
      {getBody()}
      {isLoaded && !isSelecting && goals.length >= 2 && (
        <NewGroupRow view='goals' />
      )}
      {isLoaded && !isSelecting && (
        <StoppedHoldingList kind='goal' today={today} />
      )}
      {isSelecting ? (
        <PlanBulkActions
          view='goals'
          ticked={goals
            .filter(({ item }) => selection.ids.has(item.id))
            .map(({ item, version }) => ({
              itemId: item.id,
              name: version.payload.name,
              payload: version.payload,
            }))}
          onSaved={(saved, failed) =>
            failed.length === 0 ? selection.exit() : selection.toggle(saved)
          }
        />
      ) : (
        <FloatingAction
          label='Add a goal'
          icon={<Target className='h-5 w-5' aria-hidden='true' />}
          onClick={() => setFormKey((current) => (current ?? 0) + 1)}
        />
      )}
      {openGroupId !== null && (
        <GroupSheet
          groupId={openGroupId}
          today={today}
          dial={dial}
          onClose={() => setOpenGroupId(null)}
        />
      )}
      {(formKey !== null || isRequested) && (
        <GoalForm
          key={formKey ?? 'requested'}
          isOpen
          title='Goal'
          onClose={() => {
            setFormKey(null);
            clearAdd();
          }}
        />
      )}
    </div>
  );
}

export default GoalsScreen;
