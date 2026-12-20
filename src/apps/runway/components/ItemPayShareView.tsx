import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { useStore } from 'react-redux';
import { Undo2 } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import DebugDetails from '@/components/DebugDetails';
import ActionRow from '@/components/ActionRow';
import AmountHero from '@/components/AmountHero';
import BackLink from '@/components/BackLink';
import ClearOfFooter from '@/components/ClearOfFooter';
import InlineNotice from '@/components/InlineNotice';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useAuth } from '@/hooks/useAuth';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppSelector, type RootState } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import {
  centsToInputValue,
  formatCents,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import { ActionTitle } from '@apps/runway/components/ActionSection';
import EffectPreview from '@apps/runway/components/EffectPreview';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { MAX_PURCHASE_CENTS, PAY_SHARE_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  getVersionStretches,
  isSameValue,
  resolveCurrentOrNext,
} from '@apps/runway/engine/resolve';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import type { DayRef } from '@apps/runway/store/actions/dayActions';
import {
  revertEveryPay,
  saveDayPayload,
  withDayFigure,
  withEveryPayFigure,
  writeEveryPay,
  type EveryPayBefore,
} from '@apps/runway/store/actions/itemShareActions';
import {
  layerDay,
  type PreviewChange,
  type PreviewVersion,
} from '@apps/runway/store/selectors/previewSelectors';
import {
  computeDraftView,
  selectBillProgress,
  selectComingDays,
  selectDraftHeldByItem,
  selectRefillWaitingIds,
  selectResolvedPlan,
  selectSettledKey,
  selectStance,
  type DraftView,
} from '@apps/runway/store/selectors/runwaySelectors';
import type {
  EnvelopeSealed,
  EnvelopeVersion,
  GoalSealed,
  GoalVersion,
  OpenVersion,
} from '@apps/runway/types';
import { getOneTimePayIds } from '@apps/runway/utils/payFrom';

type ShareVersion = EnvelopeVersion | GoalVersion;
type SharePayload = EnvelopeSealed | GoalSealed;
type ShareKind = 'envelope' | 'goal';

const isShareVersion = (version: OpenVersion): version is ShareVersion =>
  version.kind === 'envelope' || version.kind === 'goal';

/** What taking a saved change back needs, kept from before the write. */
interface Pending {
  uid: string;
  itemId: string;
  kind: ShareKind;
  name: string;
  day: DayRef;
  today: number;
  /** The figure the pay's own payload asks, and what it was before; undefined when the pay followed the plan. */
  cents: number;
  wrote: SharePayload;
  before: SharePayload | undefined;
  /** Set once every pay was changed, with each stretch's earlier funding. */
  ruleBack: EveryPayBefore | null;
  /** The pay's own payload has been taken off, as the every-pay change makes it. */
  isDayCleared: boolean;
}

type AddToast = ReturnType<typeof useToast>['addToast'];
type Store = ReturnType<typeof useStore<RootState>>;

/** Takes a saved change back in the order it was made, changing only its own fields and only while they are still what this action wrote; says what it reached when a step fails. */
async function undoPending(pending: Pending, addToast: AddToast, store: Store) {
  const { uid, itemId, kind, name, day, today, before, wrote, cents } = pending;
  const encryption = await getRunwayEncryption(uid);
  const tell = (title: string, error: unknown) =>
    addToast({
      title,
      description: getErrorMessage(error, ''),
      type: 'error',
    });
  if (pending.ruleBack !== null) {
    try {
      await revertEveryPay(uid, encryption, {
        itemId,
        kind,
        versions: store.getState().runway.versions.filter(isShareVersion),
        today,
        cents,
        back: pending.ruleBack,
        summary: PAY_SHARE_WORDS.itemRuleBackSummary(
          name,
          formatDateOrdinalUTC(today),
        ),
      });
    } catch (error) {
      tell(PAY_SHARE_WORDS.undoFailed, error);
      return;
    }
  }
  const expected = pending.isDayCleared ? undefined : wrote;
  if (isSameValue(before, expected)) return;
  const date = formatDateOrdinalUTC(day.expectedOn);
  try {
    await saveDayPayload(
      uid,
      encryption,
      day,
      itemId,
      before ?? null,
      {
        summary:
          before === undefined
            ? PAY_SHARE_WORDS.resetSummary(name, date)
            : PAY_SHARE_WORDS.itemRestoreSummary(name, date),
      },
      { was: expected },
    );
  } catch (error) {
    tell(
      pending.ruleBack === null
        ? PAY_SHARE_WORDS.undoFailed
        : PAY_SHARE_WORDS.itemUndoPartial(name),
      error,
    );
  }
}

interface KeepChoiceProps {
  title: string;
  body: string;
  isDisabled: boolean;
  onPick: () => void;
}

function KeepChoice({ title, body, isDisabled, onPick }: KeepChoiceProps) {
  return (
    <Button
      type='button'
      variant='tertiary'
      disabled={isDisabled}
      className='text-foreground! border-border h-auto w-full flex-col items-start justify-start gap-0.5 rounded-2xl border px-3! py-2! text-left font-normal whitespace-normal'
      onClick={onPick}
    >
      <span className='text-[15px] leading-[1.125rem] font-medium'>
        {title}
      </span>
      <span className='text-muted-foreground block text-[13px] leading-[1.125rem]'>
        <MaskedText>{body}</MaskedText>
      </span>
    </Button>
  );
}

interface ItemPayShareViewProps {
  itemId: string;
  kind: ShareKind;
  dayKey: string;
  onBack: () => void;
  onClose: () => void;
  /** Filled with this view's guarded close while it is open, for the sheet's own close. */
  closeRef: RefObject<(() => void) | null>;
}

const getAskOf = (view: DraftView | null, itemId: string) =>
  (view?.draft.lines ?? [])
    .filter((line) => line.itemId === itemId && !line.cost)
    .reduce((sum, line) => sum + line.demandCents, 0);

/** The view an envelope's or goal's sheet swaps in on an income day: what this one pay puts in, its effect on the day, and then whether to keep that for every pay. */
function ItemPayShareView({
  itemId,
  kind,
  dayKey,
  onBack,
  onClose,
  closeRef,
}: ItemPayShareViewProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { isHidden } = useValuesHidden();
  const mask = useMaskedText();
  const store = useStore<RootState>();
  const today = todayAsUtcDate();
  const items = useAppSelector((state) => state.runway.items);
  const versions = useAppSelector((state) => state.runway.versions);
  const openDays = useAppSelector((state) => state.runway.days);
  const stance = useAppSelector(selectStance);
  const heldByItem = useAppSelector(selectDraftHeldByItem);
  const waitingIds = useAppSelector(selectRefillWaitingIds);
  const settledKey = useAppSelector(selectSettledKey);
  const billProgress = useAppSelector(selectBillProgress);
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const plan = useAppSelector((state) => selectResolvedPlan(state, today));
  const day = comingDays.find((entry) => entry.dayKey === dayKey) ?? null;
  const dayPayloads = openDays.find((entry) => entry.id === dayKey)?.override
    .payloads;
  const dayPayload =
    dayPayloads !== undefined && Object.hasOwn(dayPayloads, itemId)
      ? dayPayloads[itemId]
      : undefined;
  const planned = useMemo(() => {
    const found = resolveCurrentOrNext(
      versions.filter(isShareVersion),
      itemId,
      day?.on ?? today,
    );
    return found ? found.payload : null;
  }, [versions, itemId, day, today]);
  const base: SharePayload | null = dayPayload ?? planned;

  const getView = (days: typeof openDays) =>
    computeDraftView(
      items,
      versions,
      stance,
      days,
      dayKey,
      today,
      heldByItem,
      waitingIds,
      settledKey,
      billProgress,
      { isCached: false, coming: comingDays },
    );
  const beforeView = useMemo(
    () => getView(openDays),
    // The view builder closes over exactly these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      items,
      versions,
      openDays,
      stance,
      heldByItem,
      waitingIds,
      settledKey,
      billProgress,
      comingDays,
      dayKey,
      today,
    ],
  );
  const currentCents = getAskOf(beforeView, itemId);
  const planCents = useMemo(() => {
    if (dayPayload === undefined) return null;
    const planDays = openDays.map((entry) =>
      entry.id === dayKey
        ? {
            ...entry,
            override: {
              ...entry.override,
              payloads: Object.fromEntries(
                Object.entries(entry.override.payloads ?? {}).filter(
                  ([id]) => id !== itemId,
                ),
              ),
            },
          }
        : entry,
    );
    return getAskOf(getView(planDays), itemId);
    // The view builder closes over exactly these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayPayload, openDays, dayKey, itemId, beforeView]);
  const hasExtras =
    (beforeView?.draft.lines ?? []).filter(
      (line) => line.itemId === itemId && !line.cost,
    ).length > 1;

  const [openingAmount] = useState(() =>
    isHidden ? '' : centsToInputValue(currentCents),
  );
  const [amount, setAmount] = useState(openingAmount);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [saved, setSaved] = useState<{
    pending: Pending;
    isPartial: boolean;
  } | null>(null);
  const isDirty = saved === null && amount !== openingAmount;
  const requestBack = useDiscardGuard({
    isDirty,
    isBusy: isSaving,
    onClose: onBack,
  });

  useDiscardGuard({ isDirty, isBusy: isSaving, onClose, closeRef });

  const pendingRef = useRef<Pending | null>(null);
  const isBusyRef = useRef(false);
  const isFinishingRef = useRef(false);
  const addToastRef = useRef(addToast);

  useEffect(() => {
    addToastRef.current = addToast;
  });
  useEffect(
    () => () => {
      const pending = pendingRef.current;
      if (!pending || isFinishingRef.current) return;
      pendingRef.current = null;
      addToastRef.current({
        title: PAY_SHARE_WORDS.itemSavedToast(pending.name),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: PAY_SHARE_WORDS.undo,
          onClick: () => void undoPending(pending, addToastRef.current, store),
        },
      });
    },
    [store],
  );

  const parsed = parseMoneyToCents(amount);
  const target =
    parsed !== null && parsed >= 0 && parsed <= MAX_PURCHASE_CENTS
      ? parsed
      : null;
  const settledTarget = useDeferredValue(target);
  const isSettled = target === settledTarget;
  const afterView = useMemo(() => {
    if (settledTarget === null || day === null || planned === null) return null;
    return getView(
      layerDay(openDays, {
        kind: 'day',
        day,
        itemId,
        payload: withDayFigure(
          dayPayload ?? planned,
          settledTarget,
          day.dayKey,
        ),
      }),
    );
    // The view builder closes over the other inputs it is rebuilt on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settledTarget, day, planned, dayPayload, itemId, beforeView]);

  if (base === null || day === null || beforeView === null) return null;
  const { name } = base;
  const afterAsk = afterView === null ? null : getAskOf(afterView, itemId);
  const isCapped =
    isSettled && target !== null && afterAsk !== null && afterAsk < target;
  const writeCents = target === null ? null : isCapped ? afterAsk : target;
  const isOneTime = getOneTimePayIds(plan).has(day.payLineId);
  const getBlocker = () => {
    if (target === null) return PAY_SHARE_WORDS.needsAmount;
    if (isCapped && isHidden) return PAY_SHARE_WORDS.itemOverCapHidden(name);
    return writeCents === currentCents ? PAY_SHARE_WORDS.unchanged : null;
  };
  const blocker = getBlocker();
  const changeJson =
    settledTarget !== null && settledTarget !== currentCents
      ? JSON.stringify({
          kind: 'day',
          day: {
            dayKey: day.dayKey,
            payLineId: day.payLineId,
            sourceId: day.sourceId,
            on: day.on,
          },
          itemId,
          payload: withDayFigure(base, settledTarget, day.dayKey),
        } satisfies PreviewChange)
      : null;
  const dayRef: DayRef = {
    payLineId: day.payLineId,
    sourceId: day.sourceId,
    expectedOn: day.on,
  };
  const date = formatDateOrdinalUTC(day.on);

  const toastSaved = (
    pending: Pending,
    title = PAY_SHARE_WORDS.itemSavedToast(name),
  ) => {
    pendingRef.current = null;
    addToast({
      title,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: PAY_SHARE_WORDS.undo,
        onClick: () => void undoPending(pending, addToast, store),
      },
    });
  };
  const finish = (pending: Pending, title?: string) => {
    toastSaved(pending, title);
    onClose();
  };
  const run = async (work: () => Promise<void>) => {
    if (isBusyRef.current) return;
    isBusyRef.current = true;
    setError(null);
    setFailure(null);
    setIsSaving(true);
    try {
      await work();
    } catch (saveError) {
      setError(getErrorMessage(saveError, PAY_SHARE_WORDS.saveFailed));
      setFailure(saveError);
    } finally {
      isBusyRef.current = false;
      setIsSaving(false);
    }
  };

  const save = () =>
    run(async () => {
      if (!user || writeCents === null || blocker !== null) return;
      const encryption = await getRunwayEncryption(user.uid);
      const written = withDayFigure(base, writeCents, day.dayKey);
      const pending: Pending = {
        uid: user.uid,
        itemId,
        kind,
        name,
        day: dayRef,
        today,
        cents: writeCents,
        wrote: written,
        before: dayPayload,
        ruleBack: null,
        isDayCleared: false,
      };
      await saveDayPayload(
        user.uid,
        encryption,
        dayRef,
        itemId,
        written,
        {
          summary: PAY_SHARE_WORDS.itemSummary(
            name,
            formatCents(writeCents),
            date,
          ),
        },
        { was: dayPayload },
      );
      if (isOneTime) {
        finish(pending);
        return;
      }
      pendingRef.current = pending;
      setSaved({ pending, isPartial: false });
    });

  const resetToPlan = () =>
    run(async () => {
      if (!user || dayPayload === undefined) return;
      const encryption = await getRunwayEncryption(user.uid);
      await saveDayPayload(
        user.uid,
        encryption,
        dayRef,
        itemId,
        null,
        { summary: PAY_SHARE_WORDS.resetSummary(name, date) },
        { was: dayPayload },
      );
      addToast({
        title: PAY_SHARE_WORDS.resetToast(name),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: PAY_SHARE_WORDS.undo,
          onClick: () =>
            void saveDayPayload(
              user.uid,
              encryption,
              dayRef,
              itemId,
              dayPayload,
              { summary: PAY_SHARE_WORDS.itemRestoreSummary(name, date) },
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
      onClose();
    });

  const keepForEvery = () =>
    run(async () => {
      if (!saved || !user) return;
      const { pending } = saved;
      const encryption = await getRunwayEncryption(user.uid);
      isFinishingRef.current = true;
      pendingRef.current = pending;
      const ruleBack =
        pending.ruleBack ??
        (await writeEveryPay(user.uid, encryption, {
          itemId,
          kind,
          versions: store.getState().runway.versions.filter(isShareVersion),
          today,
          cents: pending.cents,
          summary: PAY_SHARE_WORDS.itemKeepSummary(
            name,
            formatCents(pending.cents),
            formatDateOrdinalUTC(today),
          ),
        }).catch((writeError: unknown) => {
          isFinishingRef.current = false;
          pendingRef.current = pending;
          throw writeError;
        }));
      const withRule: Pending = { ...pending, ruleBack };
      pendingRef.current = withRule;
      try {
        await saveDayPayload(
          user.uid,
          encryption,
          pending.day,
          itemId,
          null,
          undefined,
          { was: pending.wrote },
        );
        finish(
          { ...withRule, isDayCleared: true },
          PAY_SHARE_WORDS.itemRuleToast(name),
        );
      } catch (clearError) {
        isFinishingRef.current = false;
        pendingRef.current = null;
        setSaved({ pending: withRule, isPartial: true });
        addToast({
          title: PAY_SHARE_WORDS.itemKeepPartial(name),
          type: 'error',
          duration: UNDO_WINDOW_MS,
          action: {
            label: PAY_SHARE_WORDS.undo,
            onClick: () => void undoPending(withRule, addToast, store),
          },
        });
        setFailure(clearError);
        setError(
          `${PAY_SHARE_WORDS.itemKeepPartial(name)} ${getErrorMessage(clearError, '')}`.trim(),
        );
      }
    });

  const undoNow = () =>
    run(async () => {
      if (!saved) return;
      pendingRef.current = null;
      await undoPending(saved.pending, addToast, store);
      onClose();
    });

  const backToSheet = () => {
    if (saved && !saved.isPartial) toastSaved(saved.pending);
    onBack();
  };

  const getRuleChangeJson = () => {
    const live = store.getState().runway.versions.filter(isShareVersion);
    const change: PreviewChange = {
      kind: 'versions',
      versions: getVersionStretches<ShareVersion, SharePayload>(
        live,
        itemId,
        today,
      ).map(
        (stretch) =>
          ({
            itemId,
            kind,
            effectiveFrom: stretch.effectiveFrom,
            effectiveUntil: stretch.effectiveUntil,
            changeId: 'what-if',
            payload:
              stretch.payload.funding.cadence.kind === 'none'
                ? stretch.payload
                : withEveryPayFigure(
                    stretch.payload,
                    saved?.pending.cents ?? 0,
                  ),
          }) as PreviewVersion,
      ),
    };
    return JSON.stringify(change);
  };

  if (saved) {
    const { pending } = saved;
    return (
      <div className='flex flex-col gap-3'>
        <BackLink onBack={backToSheet} />
        <p className='text-muted-foreground text-sm font-medium'>
          {PAY_SHARE_WORDS.savedStatus}
        </p>
        <ActionTitle>
          {mask(PAY_SHARE_WORDS.itemKeepTitle(formatCents(pending.cents)))}
        </ActionTitle>
        {!saved.isPartial && (
          <EffectPreview
            isCompact
            changeJson={getRuleChangeJson()}
            caption={PAY_SHARE_WORDS.itemKeepEffect}
          />
        )}
        <div className='flex flex-col gap-2'>
          {saved.isPartial ? (
            <>
              <KeepChoice
                title={PAY_SHARE_WORDS.tryAgain}
                body={PAY_SHARE_WORDS.itemTryAgainBody}
                isDisabled={isSaving}
                onPick={() => void keepForEvery()}
              />
              <KeepChoice
                title={PAY_SHARE_WORDS.undo}
                body={PAY_SHARE_WORDS.undoBody}
                isDisabled={isSaving}
                onPick={() => void undoNow()}
              />
            </>
          ) : (
            <>
              <KeepChoice
                title={PAY_SHARE_WORDS.itemKeepYes}
                body={PAY_SHARE_WORDS.itemKeepYesBody(
                  name,
                  formatCents(pending.cents),
                )}
                isDisabled={isSaving}
                onPick={() => void keepForEvery()}
              />
              <KeepChoice
                title={PAY_SHARE_WORDS.keepJustOnce}
                body={PAY_SHARE_WORDS.itemKeepJustOnceBody(date)}
                isDisabled={isSaving}
                onPick={() => finish(pending)}
              />
            </>
          )}
        </div>
        {error && <InlineNotice tone='warning'>{error}</InlineNotice>}
        {failure !== null && (
          <DebugDetails
            message={
              failure instanceof Error ? failure.message : String(failure)
            }
            trace={
              failure instanceof Error && failure.stack
                ? { label: 'Stack trace', text: failure.stack }
                : null
            }
          />
        )}
      </div>
    );
  }

  const snapToCap = () => {
    if (isCapped && !isHidden && afterAsk !== null) {
      setAmount(centsToInputValue(afterAsk));
    }
  };
  const getHint = () => {
    if (isCapped && !isHidden && afterAsk !== null) {
      return (
        <MaskedText>
          {PAY_SHARE_WORDS.itemCapped(name, formatCents(afterAsk))}
        </MaskedText>
      );
    }
    return hasExtras ? PAY_SHARE_WORDS.itemExtrasFolded(name) : undefined;
  };

  return (
    <div className='flex flex-1 flex-col gap-3 [&_.form-footer]:mt-auto'>
      <BackLink onBack={requestBack} />
      <ActionTitle>{PAY_SHARE_WORDS.itemTitle(name)}</ActionTitle>
      <ClearOfFooter onBlurCapture={snapToCap}>
        <AmountHero
          label={PAY_SHARE_WORDS.amount}
          value={amount}
          onChange={setAmount}
          disabled={isSaving}
          hint={getHint()}
        />
      </ClearOfFooter>
      {dayPayload !== undefined && (
        <ActionRow
          icon={<Undo2 />}
          label={
            planCents === null || isHidden
              ? PAY_SHARE_WORDS.backToPlan
              : PAY_SHARE_WORDS.itemBackToPlan(formatCents(planCents))
          }
          subtitle={PAY_SHARE_WORDS.backToPlanSub}
          isDisabled={isSaving}
          onClick={() => void resetToPlan()}
        />
      )}
      <EffectPreview changeJson={changeJson} />
      {failure !== null && (
        <DebugDetails
          message={failure instanceof Error ? failure.message : String(failure)}
          trace={
            failure instanceof Error && failure.stack
              ? { label: 'Stack trace', text: failure.stack }
              : null
          }
        />
      )}
      <ModalFooterActions
        note={error ?? blocker}
        cancelAction={
          <Button
            type='button'
            variant='secondary'
            onClick={requestBack}
            disabled={isSaving}
          >
            Cancel
          </Button>
        }
        rightActions={
          <Button
            type='button'
            className='whitespace-nowrap max-sm:px-3'
            loading={isSaving}
            disabled={isSaving || blocker !== null || !isSettled}
            onClick={() => void save()}
          >
            {isCapped && writeCents !== null
              ? mask(PAY_SHARE_WORDS.saveCapped(formatCents(writeCents)))
              : PAY_SHARE_WORDS.save}
          </Button>
        }
      />
    </div>
  );
}

export default ItemPayShareView;
