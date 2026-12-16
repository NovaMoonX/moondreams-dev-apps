import { useState } from 'react';
import { CalendarX, ChevronRight, Link2, Mail, Undo2 } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import InlineNotice from '@/components/InlineNotice';
import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import EmptyCard from '@/components/EmptyCard';
import ModalFooterActions from '@/components/ModalFooterActions';
import SectionDivider from '@/components/SectionDivider';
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
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { MaskedText } from '@apps/runway/components/MaskedText';
import CoverageHeadline from '@apps/runway/components/CoverageHeadline';
import DraftLine from '@apps/runway/components/DraftLine';
import UndatedBillsRow from '@apps/runway/components/UndatedBillsRow';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import {
  BILL_WORDS,
  CONFIRM_WORDS,
  CHECKLIST_R3_WORDS,
  DAY_CHANGES_WORDS,
  DAYS_WORDS,
  DEPOSIT_WORDS,
  DRAFT_WORDS,
  HORIZON_WORDS,
  PAY_SHARE_WORDS,
  ITEM_SHEET_R2_WORDS,
  ITEM_SHEET_WORDS,
  NEEDS_LOOK_WORDS,
} from '@apps/runway/constants';
import PairingsEditor from '@apps/runway/forms/PairingsEditor';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  EMPTY_OVERRIDE,
  markNotArrived,
  saveBillShare,
  saveDayOverride,
  undoNotArrived,
} from '@apps/runway/store/actions/dayActions';
import ConfirmedDayView from '@apps/runway/screens/days/ConfirmedDayView';
import ConfirmSheet from '@apps/runway/screens/days/ConfirmSheet';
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
import {
  PlanChangeNotice,
  PlanChangesView,
} from '@apps/runway/screens/days/PlanChangeNotice';
import {
  computeDraftView,
  selectBillProgress,
  selectChangeableKey,
  selectComingDays,
  selectDraft,
  selectDraftHeldByItem,
  selectSettledKey,
  selectLinkedDeposit,
  selectHistoryListedDays,
  selectIsDayOlderThanRecent,
  selectIsDaysLoaded,
  selectIsPlanItemsLoaded,
  selectIsMovesLoaded,
  selectIsRecordsReady,
  selectListedDays,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import { describeRange } from '@apps/runway/utils/rangeText';

import { formatDayTitle } from '@apps/runway/utils/dayTitle';
import { UNDO_WINDOW_MS } from '@/lib/undo';

interface IncomeDayScreenProps {
  dayKey: string;
  onClose: () => void;
}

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

const sortKeys = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sortKeys)
    : value !== null && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, entry]) => [key, sortKeys(entry)]),
        )
      : value;

const isSameOverride = (a: DayOverrideSealed, b: DayOverrideSealed) => {
  const normal = (entry: DayOverrideSealed) =>
    JSON.stringify(
      sortKeys({ ...entry, horizonCents: entry.horizonCents ?? {} }),
    );
  return normal(a) === normal(b);
};

/** What one coming income day does with its money, worked out each time and never stored. */
function DraftDay({ dayKey, onClose }: IncomeDayScreenProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const [isConfirming, setIsConfirming] = useState(false);
  const [isEditingFunds, setIsEditingFunds] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [openLineId, setOpenLineId] = useState<string | null>(null);
  const [fundsFromLineId, setFundsFromLineId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isShowingChanges, setIsShowingChanges] = useState(false);
  const [isReviewingUndo, setIsReviewingUndo] = useState(false);
  const [undoError, setUndoError] = useState<string | null>(null);
  const { isHidden } = useValuesHidden();
  const today = todayAsUtcDate(useNow(60_000));
  const planItems = useAppSelector((state) => state.runway.items);
  const planVersions = useAppSelector((state) => state.runway.versions);
  const openDays = useAppSelector((state) => state.runway.days);
  const heldByItem = useAppSelector(selectDraftHeldByItem);
  const settledKey = useAppSelector(selectSettledKey);
  const billProgress = useAppSelector(selectBillProgress);
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const listedDays = useAppSelector((state) => selectListedDays(state, today));
  const isPlanLoaded = useAppSelector(selectIsPlanItemsLoaded);
  const isDaysLoaded = useAppSelector(selectIsDaysLoaded);
  const isRecordsReady = useAppSelector(
    (state) => selectIsRecordsReady(state) && selectIsMovesLoaded(state),
  );
  const isLoaded = isPlanLoaded && isDaysLoaded && isRecordsReady;
  const lookahead = useDeferredLookahead(today, isLoaded);
  const view = useAppSelector((state) => selectDraft(state, dayKey, today));
  const deposit = useAppSelector((state) => selectLinkedDeposit(state, dayKey));
  const planStance = useAppSelector(selectStance);
  const changeableIds = useAppSelector(selectChangeableKey);
  const { showOnPlan } = useRunwayUrlState();

  if (!view || !isDaysLoaded || !isRecordsReady) {
    return (
      <Subview title='Income day' onClose={onClose}>
        <p className='text-muted-foreground text-sm'>
          {isLoaded ? 'This income day is not coming up.' : 'Getting this day.'}
        </p>
      </Subview>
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
    computeDraftView(
      planItems,
      planVersions,
      planStance,
      openDays.map((entry) =>
        entry.id === dayKey ? { ...entry, override: EMPTY_OVERRIDE } : entry,
      ),
      dayKey,
      today,
      heldByItem,
      settledKey,
      billProgress,
      { isCached: false, coming: comingDays },
    );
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
            }).catch((undoError: unknown) =>
              addToast({
                title: DAY_CHANGES_WORDS.undoFailed,
                description: getErrorMessage(undoError, ''),
                type: 'error',
              }),
            ),
        },
      });
    } catch (resetError) {
      setUndoError(getErrorMessage(resetError, DAY_CHANGES_WORDS.saveFailed));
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
  const notArrived = async () => {
    if (!user) return;
    setError(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const ref = {
        payLineId: day.payLineId,
        sourceId: day.sourceId,
        expectedOn: day.on,
      };
      await markNotArrived(user.uid, encryption, ref);
      addToast({
        title: CONFIRM_WORDS.markedNotArrived,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: ITEM_SHEET_R2_WORDS.undo,
          onClick: () => void undoNotArrived(user.uid, encryption, ref),
        },
      });
    } catch (markError) {
      setError(
        getErrorMessage(markError, 'This did not save. Nothing was changed.'),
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
  const funded = draft.lines.filter((line) => line.shortBy === 0);
  const unfunded = draft.lines.filter((line) => line.shortBy > 0);
  const fixIds = new Set(
    (lookahead?.problems ?? []).flatMap((problem) =>
      problem.kind === 'short' && problem.dayKey === dayKey
        ? [problem.itemId]
        : [],
    ),
  );
  const isFix = (line: DraftLineData) =>
    line.part === null && fixIds.has(line.itemId);
  const lesserCount =
    lookahead === null ? 0 : unfunded.filter((line) => !isFix(line)).length;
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
  const dayLeft = <CoverageHeadline freeCents={draft.freeToSpend.cents} />;
  const fundsNames = effectivePairings.flatMap((pairing) =>
    Object.hasOwn(items, pairing.targetItemId)
      ? [items[pairing.targetItemId].name]
      : [],
  );

  if (isReviewingUndo && override !== null && dayChanges.length > 0) {
    return (
      <Subview
        title={formatDayTitle(day.on)}
        onClose={onClose}
        headerAction={<ValuesEyeButton />}
      >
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
      </Subview>
    );
  }

  if (isShowingChanges && planChanges.length > 0) {
    return (
      <Subview
        title={formatDayTitle(day.on)}
        onClose={onClose}
        headerAction={<ValuesEyeButton />}
      >
        <PlanChangesView
          changes={planChanges}
          today={today}
          onBack={() => setIsShowingChanges(false)}
        />
      </Subview>
    );
  }

  return (
    <Subview
      title={formatDayTitle(day.on)}
      onClose={onClose}
      headerAction={<ValuesEyeButton />}
    >
      <div className='space-y-4'>
        <div className='border-border bg-accent rounded-2xl border p-4'>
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
        {planChanges.length > 0 && (
          <PlanChangeNotice
            changes={planChanges}
            onOpen={() => setIsShowingChanges(true)}
          />
        )}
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
        {undated.length > 0 && !day.carriesNoShares && (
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
            Nothing is set to be funded from this day. Add an envelope or a bill
            in Plan and it will show here.
          </EmptyCard>
        ) : (
          <div className='space-y-4'>
            {funded.length > 0 && (
              <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                {funded.map(renderLine)}
              </ul>
            )}
            {dayLeft}
            {view.leftOut.length > 0 && (
              <div className='space-y-2'>
                <SectionDivider label={PAY_SHARE_WORDS.leftOutHeading} />
                <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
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
              </div>
            )}
            {unfunded.length > 0 && (
              <div className='space-y-2'>
                <SectionDivider
                  label={
                    isHidden ? NEEDS_LOOK_WORDS.short : DRAFT_WORDS.notFunded
                  }
                />
                <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                  {unfunded.map(renderLine)}
                </ul>
                {lesserCount > 0 && (
                  <InlineNotice tone='info'>
                    {DRAFT_WORDS.lesserLeft(lesserCount, unfunded.length)}
                  </InlineNotice>
                )}
              </div>
            )}
          </div>
        )}
        <ActionGroup isRoomy caption={ITEM_SHEET_WORDS.dayMore}>
          <ActionRow
            isGrouped
            isRoomy
            hasChevron
            icon={<Link2 />}
            label={ITEM_SHEET_WORDS.funds}
            subtitle={
              fundsNames.length === 0
                ? ITEM_SHEET_WORDS.fundsSub
                : fundsNames.length > 3
                  ? `${fundsNames.slice(0, 3).join(', ')} and ${fundsNames.length - 3} more`
                  : fundsNames.join(', ')
            }
            onClick={() => setIsEditingFunds(true)}
          />
          {hasChanges && dayChanges.length > 0 && (
            <ActionRow
              isGrouped
              isRoomy
              hasChevron
              icon={<Undo2 />}
              label={DAY_CHANGES_WORDS.action(dayChanges.length)}
              subtitle={DAY_CHANGES_WORDS.actionSub(
                dayChanges.map(({ name }) => name),
              )}
              isDisabled={isSaving}
              onClick={() => setIsReviewingUndo(true)}
            />
          )}
          <UnlinkDepositRow dayKey={dayKey} dayOn={day.on} />
          <ActionRow
            isGrouped
            isRoomy
            icon={<CalendarX />}
            label={CONFIRM_WORDS.markNotArrived}
            subtitle={ITEM_SHEET_WORDS.notArrivedSub}
            isDisabled={isSaving}
            onClick={() => void notArrived()}
          />
        </ActionGroup>
        <div className='bg-background border-border sticky bottom-0 z-10 -mx-(--subview-pad) -mb-(--subview-pad) border-t px-(--subview-pad) pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]'>
          <ModalFooterActions
            note={
              error ??
              (firstHeld && isHidden ? (
                <NeedsALookRow />
              ) : firstHeld ? (
                <Button
                  type='button'
                  variant='tertiary'
                  className='text-foreground! h-auto min-h-10 w-full justify-between gap-2 px-0! text-left text-sm font-normal whitespace-normal'
                  onClick={() => setOpenLineId(firstHeld.lineId)}
                >
                  <span className='min-w-0'>
                    {(firstHeld.pairing?.heldCents ?? 0) > 0
                      ? CHECKLIST_R3_WORDS.heldNote(
                          firstHeldName,
                          formatCentsShort(firstHeld.pairing?.heldCents ?? 0),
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
              ) : undefined)
            }
            rightActions={
              <Button
                type='button'
                className='w-full'
                disabled={heldLines.length > 0 || isSaving}
                onClick={() => setIsConfirming(true)}
              >
                {CONFIRM_WORDS.action}
              </Button>
            }
          />
        </div>
      </div>
      {isConfirming && (
        <ConfirmSheet
          view={view}
          stance={stance}
          onClose={() => setIsConfirming(false)}
        />
      )}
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
    </Subview>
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
  const isOlder = useAppSelector((state) =>
    selectIsDayOlderThanRecent(state, dayKey),
  );
  const isOlderFailed = useAppSelector(
    (state) => state.runway.historyFailedFor !== null,
  );

  if (listed === null && isOlder) {
    return (
      <Subview title='Income day' onClose={onClose}>
        <p className='text-muted-foreground text-sm'>
          {isOlderFailed ? DAYS_WORDS.failedMonth : DAYS_WORDS.loadingDay}
        </p>
      </Subview>
    );
  }

  if (listed?.status === 'confirmed') {
    return <ConfirmedDayView day={listed} onClose={onClose} />;
  }
  if (listed?.status === 'notArrived') {
    return <NotArrivedView day={listed} onClose={onClose} />;
  }
  return <DraftDay dayKey={dayKey} onClose={onClose} />;
}

export default IncomeDayScreen;
