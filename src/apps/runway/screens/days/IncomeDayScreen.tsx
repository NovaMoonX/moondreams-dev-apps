import { useEffect, useState } from 'react';
import {
  ArrowUpToLine,
  CalendarCog,
  CalendarX,
  CheckCheck,
  ChevronRight,
  Ellipsis,
  History,
  Mail,
  Receipt,
  Undo2,
} from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import AskButton from '@apps/runway/components/ask/AskButton';
import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import EmptyCard from '@/components/EmptyCard';
import ModalFooterActions from '@/components/ModalFooterActions';
import FormSheet from '@/components/FormSheet';
import FoldedSection from '@/components/FoldedSection';
import PayWorkingLine from '@apps/runway/components/PayWorkingLine';
import {
  DepositFound,
  UnlinkDepositRow,
} from '@apps/runway/components/DepositFound';
import LeftOutBillRow from '@apps/runway/components/LeftOutBillRow';
import Subview from '@/components/Subview';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { useAuth } from '@/hooks/useAuth';
import { useNow } from '@/hooks/useNow';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import { useStore } from 'react-redux';
import { useAppSelector, type RootState } from '@/store';
import {
  selectComingDraft,
  selectIsDraftWalked,
} from '@apps/runway/store/selectors/lookaheadSelectors';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { getOneTimePayIds } from '@apps/runway/utils/payFrom';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { MaskedText } from '@apps/runway/components/MaskedText';
import CoverageHeadline from '@apps/runway/components/CoverageHeadline';
import DraftLine from '@apps/runway/components/DraftLine';
import UndatedBillsRow from '@apps/runway/components/UndatedBillsRow';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import {
  BILL_WORDS,
  CHECKLIST_R3_WORDS,
  DAY_CHANGES_WORDS,
  DAYS_WORDS,
  DEPOSIT_WORDS,
  DRAFT_WORDS,
  HORIZON_WORDS,
  PAY_SHARE_WORDS,
  ITEM_SHEET_WORDS,
  PAY_MORE_WORDS,
  PAYDAY_WORDS,
} from '@apps/runway/constants';
import PairingsEditor from '@apps/runway/forms/PairingsEditor';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  EMPTY_OVERRIDE,
  saveBillShare,
  saveDayOverride,
} from '@apps/runway/store/actions/dayActions';
import ConfirmedDayView from '@apps/runway/screens/days/ConfirmedDayView';
import PayBar from '@apps/runway/screens/days/payday/PayBar';
import PayDebug from '@apps/runway/screens/days/payday/PayDebug';
import PaydayWalk from '@apps/runway/screens/days/payday/PaydayWalk';
import WeeklyShare from '@apps/runway/screens/days/payday/WeeklyShare';
import { usePayDays } from '@apps/runway/screens/days/payday/usePayDays';
import { PRIORITIES } from '@apps/runway/engine/engineConstants';
import { DAY_MS } from '@apps/runway/engine/dates';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { getPaySplit } from '@apps/runway/utils/homeCards';
import {
  clearPaydayWalkRequest,
  getLineNote,
  isGroupNote,
  isShortWarned,
  isPaydayWalkRequested,
} from '@apps/runway/utils/paydaySteps';
import NotArrivedView from '@apps/runway/screens/days/NotArrivedView';
import { DayChangesView } from '@apps/runway/screens/days/DayChangesView';
import { listDayChanges } from '@apps/runway/utils/dayChanges';
import { getErrorMessage } from '@/utils/errorUtils';
import type { DraftLine as DraftLineData } from '@apps/runway/engine/draft';
import {
  getCostNameKey,
  getCostShareKey,
  getPartName,
} from '@apps/runway/engine/parts';
import { effectiveStance } from '@apps/runway/engine/stance';
import type {
  DayOverrideSealed,
  HoldChoice,
  ItemKind,
} from '@apps/runway/types';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { listChangesBetweenIncomeDays } from '@apps/runway/engine/planChanges';
import { PlanChangesView } from '@apps/runway/screens/days/PlanChangeNotice';
import { hashOverride } from '@apps/runway/engine/fingerprint';
import {
  selectChangeableKey,
  selectDraft,
  selectLinkedDeposit,
  selectHistoryListedDays,
  selectIsDayOlderThanRecent,
  selectIsDaysLoaded,
  selectIsPlanItemsLoaded,
  selectIsMovesLoaded,
  selectIsRecordsReady,
  selectListedDays,
  selectStance,
  selectResolvedPlan,
} from '@apps/runway/store/selectors/runwaySelectors';
import { describeRange } from '@apps/runway/utils/rangeText';

import { formatDayTitle } from '@apps/runway/utils/dayTitle';
import { UNDO_WINDOW_MS } from '@/lib/undo';

interface IncomeDayScreenProps {
  dayKey: string;
  onClose: () => void;
}

const WALK_OPENS_DAYS = 2;

const getNameKey = (line: DraftLineData) =>
  line.costId ? getCostNameKey(line.itemId, line.costId) : line.itemId;

const getShareKey = (line: DraftLineData) =>
  line.costId ? getCostShareKey(line.itemId, line.costId) : line.itemId;

const getFallbackName = (line: DraftLineData) => {
  if (line.cost) return HORIZON_WORDS.costFallback;
  return line.bill ? DRAFT_WORDS.billFallback : 'Envelope';
};

const getKind = (line: DraftLineData, isKnown: boolean): ItemKind | null => {
  if (!isKnown) return null;
  if (line.costId || line.reason.cadence === 'horizonExtra') return 'horizon';
  return line.bill ? 'bill' : 'envelope';
};

const isSameOverride = (a: DayOverrideSealed, b: DayOverrideSealed) =>
  hashOverride(a) === hashOverride(b);

interface DraftDayProps extends IncomeDayScreenProps {
  onWalk: () => void;
  onNotArrived: () => void;
}

/** What one coming income day does with its money, worked out each time and never stored. */
function DraftDay({ dayKey, onClose, onWalk, onNotArrived }: DraftDayProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const [isEditingFunds, setIsEditingFunds] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isShowingMore, setIsShowingMore] = useState(false);
  const [openLineId, setOpenLineId] = useState<string | null>(null);
  const [fundsFromLineId, setFundsFromLineId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isShowingChanges, setIsShowingChanges] = useState(false);
  const [isReviewingUndo, setIsReviewingUndo] = useState(false);
  const { nextPayOn } = usePayDays(dayKey);
  const [undoError, setUndoError] = useState<{
    text: string;
    raw: string;
  } | null>(null);
  const { isHidden } = useValuesHidden();
  const today = todayAsUtcDate(useNow(60_000));
  const planItems = useAppSelector((state) => state.runway.items);
  const planVersions = useAppSelector((state) => state.runway.versions);
  const openDays = useAppSelector((state) => state.runway.days);
  const listedDays = useAppSelector((state) => selectListedDays(state, today));
  const isPlanLoaded = useAppSelector(selectIsPlanItemsLoaded);
  const isDaysLoaded = useAppSelector(selectIsDaysLoaded);
  const isRecordsReady = useAppSelector(
    (state) => selectIsRecordsReady(state) && selectIsMovesLoaded(state),
  );
  const isLoaded = isPlanLoaded && isDaysLoaded && isRecordsReady;
  const lookahead = useDeferredLookahead(today, isLoaded);
  const store = useStore<RootState>();
  const deposit = useAppSelector((state) => selectLinkedDeposit(state, dayKey));
  const view = useAppSelector((state) =>
    selectComingDraft(state, dayKey, today, { lookahead }),
  );
  // Until the walk lands the draft is the pay alone: only the pay itself shows.
  const isAwaitingWalk = useAppSelector(
    (state) => !lookahead && selectIsDraftWalked(state, dayKey, today),
  );
  const planStance = useAppSelector(selectStance);
  const changeableIds = useAppSelector(selectChangeableKey);
  const { showOnPlan, showTab } = useRunwayUrlState();
  const level = useAppSelector(selectLevel);
  const plan = useAppSelector((state) => selectResolvedPlan(state, today));

  if (!view || !isDaysLoaded || !isRecordsReady) {
    return (
      <p className='text-muted-foreground text-sm'>
        {isLoaded ? 'This income day is not coming up.' : 'Getting this day.'}
      </p>
    );
  }

  const { day, draft, items, sourceNames, override, inheritedPairings } = view;
  const previousOn = [...listedDays.open, ...listedDays.confirmed]
    .filter((other) => other.payLineId === day.payLineId && other.on < day.on)
    .reduce<number | null>(
      (latest, other) =>
        latest === null ? other.on : Math.max(latest, other.on),
      null,
    );
  const planChanges =
    previousOn === null
      ? []
      : listChangesBetweenIncomeDays(
          planVersions,
          planItems,
          previousOn,
          day.on,
          day.payLineId,
        );
  const heldLines = draft.lines.filter(
    (line) => line.pairing?.state === 'held',
  );
  const firstHeld = heldLines[0] ?? null;
  const firstHeldName =
    firstHeld !== null && Object.hasOwn(items, firstHeld.itemId)
      ? items[firstHeld.itemId].name
      : DRAFT_WORDS.billFallback;
  const effectivePairings = override?.pairings ?? inheritedPairings;
  const hasChanges =
    override !== null &&
    (override.pairings !== null ||
      Object.keys(override.holdResolutions).length > 0 ||
      Object.keys(override.payloads).length > 0 ||
      Object.keys(override.billCents).length > 0 ||
      Object.keys(override.horizonCents ?? {}).length > 0);
  const dayChanges =
    override === null
      ? []
      : listDayChanges(override, view, null, inheritedPairings);
  const getPlanView = () =>
    selectComingDraft(store.getState(), dayKey, today, {
      lookahead,
      openDays: openDays.map((entry) =>
        entry.id === dayKey ? { ...entry, override: EMPTY_OVERRIDE } : entry,
      ),
    });
  const dayRef = {
    payLineId: day.payLineId,
    sourceId: day.sourceId,
    expectedOn: day.on,
  };
  const undoAll = async () => {
    if (!user || override === null) return;
    const reviewed = override;
    const count = dayChanges.length;
    setUndoError(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      await saveDayOverride(user.uid, encryption, dayRef, (current) => {
        if (!isSameOverride(current, reviewed))
          throw new Error(DAY_CHANGES_WORDS.changedSince);
        return EMPTY_OVERRIDE;
      });
      setIsReviewingUndo(false);
      addToast({
        title: DAY_CHANGES_WORDS.undone(count),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: DAY_CHANGES_WORDS.undo,
          onClick: () =>
            void saveDayOverride(user.uid, encryption, dayRef, (current) => {
              if (!isSameOverride(current, EMPTY_OVERRIDE))
                throw new Error(DAY_CHANGES_WORDS.undoChangedSince);
              return reviewed;
            }).catch((restoreError: unknown) => {
              console.error(restoreError);
              addToast({
                title: DAY_CHANGES_WORDS.undoFailed,
                description: getErrorMessage(restoreError, ''),
                type: 'error',
              });
            }),
        },
      });
    } catch (resetError) {
      setUndoError({
        text: getErrorMessage(resetError, DAY_CHANGES_WORDS.saveFailed),
        raw:
          resetError instanceof Error
            ? `${resetError.name}: ${resetError.message}`
            : String(resetError),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const persist = async (
    change: (current: typeof EMPTY_OVERRIDE) => typeof EMPTY_OVERRIDE,
  ) => {
    if (!user) return;
    const encryption = await getRunwayEncryption(user.uid);
    await saveDayOverride(
      user.uid,
      encryption,
      { payLineId: day.payLineId, sourceId: day.sourceId, expectedOn: day.on },
      change,
    );
  };
  const save = async (
    change: (current: typeof EMPTY_OVERRIDE) => typeof EMPTY_OVERRIDE,
  ) => {
    setError(null);
    setIsSaving(true);
    try {
      await persist(change);
    } catch (saveError) {
      setError(
        getErrorMessage(saveError, 'This did not save. Nothing was changed.'),
      );
    } finally {
      setIsSaving(false);
    }
  };
  const choose = (line: DraftLineData, choice: HoldChoice) =>
    save((current) => ({
      ...current,
      holdResolutions: { ...current.holdResolutions, [line.itemId]: choice },
    }));
  const undoChoice = (line: DraftLineData) =>
    save((current) => ({
      ...current,
      holdResolutions: Object.fromEntries(
        Object.entries(current.holdResolutions).filter(
          ([itemId]) => itemId !== line.itemId,
        ),
      ),
    }));
  const resetShare = async (line: DraftLineData) => {
    const before = override?.billCents?.[getShareKey(line)];
    if (!user || before === undefined) return;
    const nameKey = getNameKey(line);
    const name = Object.hasOwn(items, nameKey)
      ? items[nameKey].name
      : DRAFT_WORDS.billFallback;
    const date = formatDateOrdinalUTC(day.on);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      await saveBillShare(
        user.uid,
        encryption,
        dayRef,
        getShareKey(line),
        null,
        {
          itemId: line.itemId,
          summary: PAY_SHARE_WORDS.resetSummary(name, date),
          note: null,
        },
      );
      addToast({
        title: PAY_SHARE_WORDS.resetToast(name),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: PAY_SHARE_WORDS.undo,
          onClick: () =>
            void saveBillShare(
              user.uid,
              encryption,
              dayRef,
              getShareKey(line),
              before,
              {
                itemId: line.itemId,
                summary: PAY_SHARE_WORDS.restoreSummary(
                  name,
                  formatCents(before),
                  date,
                ),
                note: null,
              },
              { was: undefined },
            ).catch((undoError: unknown) =>
              addToast({
                title: PAY_SHARE_WORDS.undoFailed,
                description: getErrorMessage(undoError, ''),
                type: 'error',
              }),
            ),
        },
      });
    } catch (resetError) {
      addToast({
        title: PAY_SHARE_WORDS.saveFailed,
        description: getErrorMessage(resetError, ''),
        type: 'error',
      });
    }
  };
  const fixIds = new Set(
    (lookahead?.problems ?? []).flatMap((problem) =>
      problem.kind === 'short' && problem.dayKey === dayKey
        ? [problem.itemId]
        : [],
    ),
  );
  const isFix = (line: DraftLineData) =>
    line.part === null && fixIds.has(line.itemId) && isShortWarned(line);
  const title = day.sourceName ?? day.payLineName;

  const undated = lookahead?.undated ?? [];
  const openUndated = () =>
    afterBackLayersClose(
      () =>
        void showOnPlan(
          'bills',
          undated.length === 1
            ? { itemId: undated[0].billId, step: 'due' }
            : 'undatedBills',
        ),
    );

  const renderLine = (line: (typeof draft.lines)[number]) => {
    const nameKey = getNameKey(line);
    const isKnown = Object.hasOwn(items, nameKey);
    const envelope = isKnown
      ? items[nameKey]
      : {
          name: getFallbackName(line),
          emoji: null,
        };
    return (
      <DraftLine
        key={line.lineId}
        line={line}
        isWarning={isFix(line)}
        dayLeftCents={draft.freeToSpend.cents}
        isOpen={openLineId === line.lineId}
        onOpenChange={(isOpen) => setOpenLineId(isOpen ? line.lineId : null)}
        name={getPartName(envelope.name, line, draft.lines)}
        itemName={
          Object.hasOwn(items, line.itemId) ? items[line.itemId].name : ''
        }
        kind={getKind(line, isKnown)}
        sourceNames={sourceNames}
        daySourceId={day.sourceId}
        today={today}
        dayKey={dayKey}
        onChoose={choose}
        onUndoChoice={undoChoice}
        isChoosing={isSaving}
        isDayOnly={
          Object.hasOwn(override?.payloads ?? {}, line.itemId) ||
          Object.hasOwn(override?.billCents ?? {}, getShareKey(line)) ||
          (line.reason.cadence === 'horizonExtra' &&
            Object.hasOwn(override?.horizonCents ?? {}, line.itemId))
        }
        onResetShare={resetShare}
        canChange={
          day.on >= today &&
          (line.cost != null || changeableIds.has(line.itemId))
        }
        onOpenFunds={() => {
          setFundsFromLineId(line.lineId);
          setIsEditingFunds(true);
        }}
      />
    );
  };
  const stance = effectiveStance(planStance, day.stanceOverride);
  const statusLine =
    deposit !== null
      ? DEPOSIT_WORDS.foundStatus
      : (describeRange(
          day.amount,
          stance,
          'income',
          Boolean(day.stanceOverride),
        ) ?? ITEM_SHEET_WORDS.draftStatus);

  const getHeldNote = () => {
    if (!firstHeld) return undefined;
    if (isHidden) return <NeedsALookRow />;
    const heldCents = firstHeld.pairing?.heldCents ?? 0;
    return (
      <Button
        type='button'
        variant='tertiary'
        className='text-foreground! h-auto min-h-10 w-full justify-between gap-2 px-0! text-left text-sm font-normal whitespace-normal'
        onClick={() => setOpenLineId(firstHeld.lineId)}
      >
        <span className='min-w-0'>
          {heldCents > 0
            ? CHECKLIST_R3_WORDS.heldNote(
                firstHeldName,
                formatCentsShort(heldCents),
              )
            : CHECKLIST_R3_WORDS.shortNote(
                firstHeldName,
                formatCentsShort(firstHeld.shortBy),
              )}
        </span>
        <ChevronRight
          className='text-muted-foreground h-4 w-4 shrink-0'
          aria-hidden='true'
        />
      </Button>
    );
  };
  const heldNote = getHeldNote();

  if (isReviewingUndo && override !== null && dayChanges.length > 0) {
    return (
      <DayChangesView
        changes={listDayChanges(
          override,
          view,
          getPlanView(),
          inheritedPairings,
        )}
        isSaving={isSaving}
        error={undoError}
        onBack={() => {
          setUndoError(null);
          setIsReviewingUndo(false);
        }}
        onConfirm={() => void undoAll()}
      />
    );
  }

  if (isShowingChanges && planChanges.length > 0) {
    return (
      <PlanChangesView
        changes={planChanges}
        today={today}
        onBack={() => setIsShowingChanges(false)}
      />
    );
  }

  const isNear = day.on - today <= WALK_OPENS_DAYS * DAY_MS || deposit !== null;
  const split = getPaySplit(draft.lines, draft.freeToSpend.cents);
  const groups = PRIORITIES.map((priority) => {
    const lines = draft.lines.filter((line) => line.tier === priority);
    return {
      priority,
      lines,
      totalCents: lines.reduce((sum, line) => sum + line.cents, 0),
      noteCount: lines.filter((line) => isFix(line) || isGroupNote(line, today))
        .length,
      hasFix: lines.some(
        (line) =>
          isFix(line) ||
          (getLineNote(line, today) === 'short' && isShortWarned(line)),
      ),
    };
  }).filter((group) => group.lines.length > 0);
  const isMonthly = planVersions.some(
    (version) =>
      version.kind === 'payLine' &&
      version.itemId === day.payLineId &&
      version.payload.schedule.kind === 'monthly',
  );
  const wantCents = draft.lines
    .filter((line) => line.tier === 'want' && !line.bill && !line.cost)
    .reduce((sum, line) => sum + line.cents, 0);
  const isOneTime = getOneTimePayIds(plan).has(day.payLineId);
  const actions = [
    {
      icon: <ArrowUpToLine />,
      label: PAY_MORE_WORDS.funds,
      subtitle: PAY_MORE_WORDS.fundsSub,
      onSelect: () => setIsEditingFunds(true),
    },
    planChanges.length > 0 && {
      icon: <History />,
      label: PAYDAY_WORDS.changes,
      subtitle: PAY_MORE_WORDS.changesSub,
      onSelect: () => setIsShowingChanges(true),
    },
    {
      icon: <CalendarCog />,
      label: PAYDAY_WORDS.planChange,
      subtitle: PAY_MORE_WORDS.planSub,
      onSelect: () => {
        onClose();
        afterBackLayersClose(
          () =>
            void showOnPlan('income', {
              itemId: day.payLineId,
              dayKey: day.dayKey,
            }),
        );
      },
    },
    hasChanges &&
      dayChanges.length > 0 && {
        icon: <Undo2 />,
        label: DAY_CHANGES_WORDS.action(dayChanges.length),
        subtitle: DAY_CHANGES_WORDS.actionSub(
          dayChanges.map((change) => change.name),
        ),
        onSelect: () => setIsReviewingUndo(true),
      },
    !isNear && {
      icon: <CheckCheck />,
      label: PAYDAY_WORDS.already,
      subtitle: PAY_MORE_WORDS.alreadySub,
      onSelect: onWalk,
    },
    // The same rule the walk opens by: a pay weeks out can't have failed to come yet.
    isNear && {
      icon: <CalendarX />,
      label: PAY_MORE_WORDS.without(isOneTime),
      subtitle: PAY_MORE_WORDS.withoutSub,
      onSelect: onNotArrived,
    },
  ].flatMap((action) => (action ? [action] : []));

  return (
    <>
      <div className='space-y-4'>
        <div className='border-border bg-accent flex items-start gap-2 rounded-2xl border p-4'>
          <div className='min-w-0 flex-1'>
            <p className='text-muted-foreground text-sm font-medium break-words'>
              {day.sourceName ? `${title}, ${day.payLineName}` : title}
            </p>
            <p className='text-4xl font-semibold tracking-tight tabular-nums'>
              <MaskedText>{formatCents(draft.moneyCents)}</MaskedText>
            </p>
            <p className='text-muted-foreground text-sm'>
              <MaskedText>{statusLine}</MaskedText>
            </p>
          </div>
          <Button
            type='button'
            variant='tertiary'
            size='stripped'
            className="relative grid size-9 shrink-0 place-items-center before:absolute before:-inset-1 before:content-['']"
            aria-label={PAYDAY_WORDS.more}
            aria-haspopup='dialog'
            disabled={isSaving}
            onClick={() => setIsShowingMore(true)}
          >
            <Ellipsis className='size-5' aria-hidden='true' />
          </Button>
        </div>
        <div className='relative'>
          {isAwaitingWalk && (
            <PayWorkingLine className='absolute inset-x-0 top-0' />
          )}
          <div className={join('space-y-4', isAwaitingWalk && 'invisible')}>
            <DepositFound
              dayKey={dayKey}
              confirmedCents={null}
              plannedCents={
                day.amount.lowCents === day.amount.highCents
                  ? draft.moneyCents
                  : null
              }
              onCorrect={null}
            />
            {day.on <= today && undated.length > 0 && !day.carriesNoShares && (
              <UndatedBillsRow
                names={undated.map(({ name }) => name)}
                label={BILL_WORDS.offPlanTitle(
                  undated.map(({ name }) => (name === '' ? 'A bill' : name)),
                )}
                detail={BILL_WORDS.offPlanDetail(undated.length)}
                onOpen={openUndated}
              />
            )}
            {draft.lines.length === 0 ? (
              <EmptyCard icon={<Mail className='h-5 w-5' />}>
                Nothing planned for this day
              </EmptyCard>
            ) : (
              <>
                <PayBar
                  split={split}
                  groups={groups.map((group) => ({
                    ...group,
                    rows: group.lines.map(renderLine),
                  }))}
                />
              </>
            )}
            {(draft.lines.length === 0 ||
              isHidden ||
              draft.freeToSpend.cents < 0) && (
              <CoverageHeadline freeCents={draft.freeToSpend.cents} />
            )}
            {isMonthly && (
              <WeeklyShare
                payOn={day.on}
                nextOn={nextPayOn}
                freeCents={draft.freeToSpend.cents}
                wantCents={wantCents}
              />
            )}
            {view.leftOut.length > 0 && (
              <FoldedSection
                label={PAY_SHARE_WORDS.leftOutHeading}
                count={view.leftOut.length}
              >
                <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
                  {view.leftOut.map((entry) => (
                    <LeftOutBillRow
                      key={entry.itemId}
                      billId={entry.itemId}
                      fundedBy={entry.fundedBy}
                      today={today}
                      dayKey={dayKey}
                      dayOn={day.on}
                    />
                  ))}
                </ul>
              </FoldedSection>
            )}
            <ActionGroup isRoomy>
              {level !== 'plan' && day.on <= today && previousOn !== null && (
                <ActionRow
                  isGrouped
                  isRoomy
                  hasChevron
                  icon={<Receipt />}
                  label={PAYDAY_WORDS.sinceLast}
                  subtitle={PAYDAY_WORDS.sinceLastSub}
                  onClick={() => {
                    onClose();
                    showTab('spend');
                  }}
                />
              )}
              <UnlinkDepositRow dayKey={dayKey} dayOn={day.on} />
            </ActionGroup>
            <PayDebug dayKey={dayKey} />
            {(isNear || error) && (
              <div className='bg-background border-border sticky bottom-0 z-10 -mx-(--subview-pad) -mb-(--subview-pad) border-t px-(--subview-pad) pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]'>
                <ModalFooterActions
                  note={error ?? heldNote}
                  rightActions={
                    <Button
                      type='button'
                      className='w-full'
                      disabled={heldLines.length > 0 || isSaving}
                      onClick={onWalk}
                    >
                      {PAYDAY_WORDS.go}
                    </Button>
                  }
                />
              </div>
            )}
          </div>
        </div>
      </div>
      <FormSheet
        isOpen={isShowingMore}
        onClose={() => setIsShowingMore(false)}
        title={PAYDAY_WORDS.more}
      >
        <ActionGroup isRoomy>
          {actions.map(({ icon, label, subtitle, onSelect }) => (
            <ActionRow
              key={label}
              isGrouped
              isRoomy
              hasChevron
              icon={icon}
              label={label}
              subtitle={subtitle}
              onClick={() => {
                setIsShowingMore(false);
                afterBackLayersClose(onSelect, { keepsPage: true });
              }}
            />
          ))}
        </ActionGroup>
      </FormSheet>
      {isEditingFunds && (
        <PairingsEditor
          isOpen
          title={ITEM_SHEET_WORDS.fundsTitle(title)}
          fromLabel={title}
          locked={[]}
          initial={effectivePairings}
          payAmount={day.amount}
          day={day}
          onClose={() => {
            setIsEditingFunds(false);
            setOpenLineId(fundsFromLineId);
            setFundsFromLineId(null);
          }}
          onSave={async (pairings) => {
            if (JSON.stringify(pairings) === JSON.stringify(effectivePairings))
              return;
            await persist((current) => ({ ...current, pairings }));
          }}
        />
      )}
    </>
  );
}

/** One income day: its draft while it is coming, what was confirmed once it has arrived, or a way to put it back after it did not. */
function IncomeDayScreen({ dayKey, onClose }: IncomeDayScreenProps) {
  const today = todayAsUtcDate(useNow(60_000));
  const listed = useAppSelector((state) => {
    const { open, confirmed } = selectListedDays(state, today);
    return (
      [...open, ...confirmed, ...selectHistoryListedDays(state, today)].find(
        (entry) => entry.dayKey === dayKey,
      ) ?? null
    );
  });
  const on = useAppSelector(
    (state) => listed?.on ?? selectDraft(state, dayKey, today)?.day.on ?? null,
  );
  const isOlder = useAppSelector((state) =>
    selectIsDayOlderThanRecent(state, dayKey),
  );
  const isOlderFailed = useAppSelector(
    (state) => state.runway.historyFailedFor !== null,
  );
  const [isWalking, setIsWalking] = useState(() =>
    isPaydayWalkRequested(dayKey),
  );
  useEffect(() => clearPaydayWalkRequest(), []);
  const [isMissing, setIsMissing] = useState(false);

  if (listed === null && isOlder) {
    return (
      <Subview title='Income day' onClose={onClose}>
        <p className='text-muted-foreground text-sm'>
          {isOlderFailed ? DAYS_WORDS.failedMonth : DAYS_WORDS.loadingDay}
        </p>
      </Subview>
    );
  }

  if (
    listed &&
    ((isMissing && listed.status !== 'confirmed') ||
      listed.status === 'notArrived')
  ) {
    return (
      <NotArrivedView
        day={listed}
        onClose={onClose}
        onBack={isMissing ? () => setIsMissing(false) : undefined}
      />
    );
  }

  const walk = () => setIsWalking(true);
  return (
    <>
      <Subview
        title={on === null ? 'Income day' : formatDayTitle(on)}
        onClose={onClose}
        headerAction={
          <div className='flex shrink-0 items-center gap-3'>
            <AskButton screen='days' dayKey={dayKey} isFaceOnly />
            <ValuesEyeButton />
          </div>
        }
      >
        {listed?.status === 'confirmed' ? (
          <ConfirmedDayView day={listed} onWalk={walk} />
        ) : (
          <DraftDay
            dayKey={dayKey}
            onClose={onClose}
            onWalk={walk}
            onNotArrived={() => setIsMissing(true)}
          />
        )}
      </Subview>
      {isWalking && (
        <PaydayWalk dayKey={dayKey} onClose={() => setIsWalking(false)} />
      )}
    </>
  );
}

export default IncomeDayScreen;
