import { settleQueuedWrite } from '@/lib/firebase/queuedWrite';
import { useEffect, useRef, useState } from 'react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { toDateInputValue } from '@/utils/dateInputUtils';
import { useStore } from 'react-redux';

import { useAppSelector, type RootState } from '@/store';
import {
  ACCOUNT_WORDS,
  CARRY_WORDS,
  CHANGE_GIVES_WORDS,
  CHANGE_WORDS,
  PART_OF_WORDS,
  PAY_SHARE_WORDS,
} from '@apps/runway/constants';
import type { BillPin } from '@apps/runway/engine/billShare';
import { restoreBillPins } from '@apps/runway/store/actions/dayActions';
import { getErrorMessage } from '@/utils/errorUtils';
import { DAY_MS, todayAsUtcDate } from '@apps/runway/engine/dates';
import { useWarningHint } from '@apps/runway/hooks/useWarningHint';
import {
  getVersionStretches,
  getChangedKeys,
  isSameValue,
  type VersionStretch,
  planStretches,
  resolveVersion,
  type StretchPlan,
} from '@apps/runway/engine/resolve';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  carryDayOverrides,
  saveDayOverride,
} from '@apps/runway/store/actions/dayActions';
import { changeItem } from '@apps/runway/store/actions/itemActions';
import {
  useChangeChoices,
  type SideEdit,
} from '@apps/runway/forms/useChangeChoices';
import {
  useChangeStart,
  type ChangeStart,
} from '@apps/runway/forms/useStartFields';
import {
  previewOverrideCarry,
  type PreviewChange,
  type PreviewUnpin,
  type PreviewVersion,
} from '@apps/runway/store/selectors/previewSelectors';
import {
  selectAllAccounts,
  selectAllCards,
  selectAllHorizonItems,
  selectComingDays,
  selectGroups,
  selectHorizonVersionId,
  selectResolvedPlan,
  selectSettledKey,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  describeChange,
  isIdleItem,
  isMoneylessChange,
  isSamePayload,
  type ItemPayload,
} from '@apps/runway/utils/changeText';
import { describePayChoice } from '@apps/runway/utils/payFrom';
import {
  getChangeSpan,
  getFromWhenOptions,
  type ChangeSpan,
  type FromWhenValue,
} from '@apps/runway/utils/fromWhen';
import { rebaseChange, takeOnDay } from '@apps/runway/utils/startFields';
import {
  isWithin,
  keepsForItem,
  listTakenDays,
  needsConnection,
} from '@apps/runway/utils/dayEdits';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import type {
  EnvelopeSealed,
  GoalSealed,
  GroupSealed,
  ItemKind,
  OpenVersion,
} from '@apps/runway/types';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { getCardNamer } from '@apps/runway/engine/pairing';

const describeSide = ({ current, candidate }: SideEdit) => {
  const { amount } = candidate.funding;
  if ('state' in candidate && candidate.state === 'paused') return 'Paused';
  return amount.kind === 'exact' && current.funding.amount.kind === 'exact'
    ? `${formatCents(current.funding.amount.cents)} to ${formatCents(amount.cents)} each pay`
    : 'Updated';
};

export type ChangeStep = 'form' | 'when' | 'reason';

/** What an afterSave step cleared, so the toast can offer an Undo. */
export interface PinsCleared {
  cleared: BillPin[];
  billId: string;
  billName: string;
}

interface UseChangeFlowArgs {
  itemId: string;
  kind: ItemKind;
  current: ItemPayload;
  /** What the form builds now; null while it is not finished. */
  candidate: ItemPayload | null;
  /** The income day whose screen opened the form; the "this income day" answers then mean it. */
  presetDayKey?: string | null;
  /** A group the person named while changing a bill, written in the same batch as the change. */
  newGroup?: GroupSealed | null;
  onDone: () => void;
  /** Runs once the change is written, for what the change makes stale; a failure is told, never hidden. */
  afterSave?: (
    effectiveFrom: number,
    effectiveUntil: number | null,
  ) => Promise<PinsCleared | void>;
  /** The change replaces this bill's per-pay figures, so its preview is drawn without them. */
  clearsPins?: boolean;
  /** A kept draft's note and "from when", when the form starts from one. */
  initialNote?: string;
  initialFrom?: FromWhenValue;
  /** The open event the change is part of when the form opens, as when it was started from that event. */
  presetEventId?: string | null;
  /** The change is planned for a later day: it starts on that question, and the "When it starts" row offers only later starts. */
  planAhead?: 'date' | 'stretch' | null;
  /** A Kept in pick is saved after the change, by a transaction. */
  hasKeptInChange?: boolean;
  /** The form itself asks when it starts, so the step after it is not needed. */
  asksStartInForm?: boolean;
  /** Passed by a form that reads the start itself, to fill its fields for that day. */
  start?: ChangeStart;
}

/** The kinds of item whose planned change can belong to an event. */
const LINKABLE_KINDS: readonly ItemKind[] = [
  'payLine',
  'bill',
  'envelope',
  'goal',
];

/** What one income day's own version of an envelope or goal may differ in. */
const getDayOnlyBlocker = (
  kind: ItemKind,
  current: ItemPayload,
  candidate: ItemPayload,
) => {
  if (kind !== 'envelope' && kind !== 'goal') return CHANGE_WORDS.dayOnlyFields;
  const own = current as EnvelopeSealed | GoalSealed;
  const next = candidate as EnvelopeSealed | GoalSealed;
  const allowed = {
    ...own,
    funding: next.funding,
    extras: next.extras,
    priority: next.priority,
    orderIndex: next.orderIndex,
  };
  return isSamePayload(allowed, next) ? null : CHANGE_WORDS.dayOnlyFields;
};

/** The change an edit would make, as text the preview reads: the versions it writes, or one income day's own payload. */
const getChangeJson = (
  itemId: string,
  kind: ItemKind,
  candidate: ItemPayload | null,
  span: ChangeSpan | null,
  plan: StretchPlan<ItemPayload> | null,
  unpin: PreviewUnpin | undefined,
  dayEdits: Extract<PreviewChange, { kind: 'versions' }>['dayEdits'],
) => {
  if (candidate === null || span === null) return null;
  if (span.kind === 'day') {
    const change: PreviewChange = {
      kind: 'day',
      day: span.day,
      itemId,
      payload: candidate as EnvelopeSealed | GoalSealed,
    };
    return JSON.stringify(change);
  }
  const written = plan?.written ?? [
    {
      payload: candidate,
      effectiveFrom: span.effectiveFrom,
      effectiveUntil: span.effectiveUntil,
    },
  ];
  const change: PreviewChange = {
    kind: 'versions',
    unpin,
    dayEdits,
    versions: written.map(
      (stretch) =>
        ({
          itemId,
          kind,
          effectiveFrom: stretch.effectiveFrom,
          effectiveUntil: stretch.effectiveUntil,
          changeId: 'what-if',
          payload: stretch.payload,
        }) as PreviewVersion,
    ),
  };
  return JSON.stringify(change);
};

const dayOf = (on: number | null) =>
  on === null ? 'open' : new Date(on).toISOString().slice(0, 10);

/** What differs between the stretches a person reviewed and the ones about to be written: days and field names only, never amounts. */
const describeStale = (
  reviewed: readonly VersionStretch<object>[],
  written: readonly VersionStretch<object>[],
) => [
  `Stretches reviewed: ${reviewed.length}, now: ${written.length}`,
  ...written.flatMap((now, index) => {
    const before = reviewed[index];
    if (!before)
      return [`Stretch ${index + 1} is new (${dayOf(now.effectiveFrom)})`];
    const days =
      before.effectiveFrom !== now.effectiveFrom ||
      before.effectiveUntil !== now.effectiveUntil
        ? [
            `days ${dayOf(before.effectiveFrom)}–${dayOf(before.effectiveUntil)} → ${dayOf(now.effectiveFrom)}–${dayOf(now.effectiveUntil)}`,
          ]
        : [];
    const keys = getChangedKeys(before.payload, now.payload).map(String);
    const parts = [
      ...days,
      ...(keys.length > 0 ? [`fields ${keys.join(', ')}`] : []),
    ];
    return parts.length === 0
      ? []
      : [`Stretch ${index + 1}: ${parts.join('; ')}`];
  }),
];

/** The state an edit shares across every kind of item: when it starts, the reason step, and one guarded save. */
export function useChangeFlow({
  itemId,
  kind,
  current,
  candidate,
  presetDayKey = null,
  newGroup = null,
  onDone,
  afterSave,
  clearsPins = false,
  initialNote = '',
  initialFrom,
  presetEventId = null,
  planAhead = null,
  hasKeptInChange = false,
  asksStartInForm = false,
  start,
}: UseChangeFlowArgs) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const store = useStore<RootState>();
  const today = todayAsUtcDate();
  const allDays = useAppSelector((state) => selectComingDays(state, today));
  // A pay changed for a number of income days counts its own days; everything else is funded on every income day.
  const days =
    kind === 'payLine'
      ? allDays.filter(({ payLineId }) => payLineId === itemId)
      : allDays;
  const groups = useAppSelector((state) => selectGroups(state, today));
  const allCards = useAppSelector(selectAllCards);
  const allAccounts = useAppSelector(selectAllAccounts);
  const resolvedPlan = useAppSelector((state) =>
    selectResolvedPlan(state, today),
  );
  const allVersions = useAppSelector((state) => state.runway.versions);
  const openDays = useAppSelector((state) => state.runway.days);
  const ownStart = useChangeStart(initialFrom, planAhead);
  const { startFrom, from, setFrom, hasPickedWhen, setHasPickedWhen } =
    start ?? ownStart;
  const [eventId, setEventId] = useState<string | null>(presetEventId);
  const [step, setStepState] = useState<ChangeStep>('form');
  const reviewedRef = useRef<StretchPlan<ItemPayload>['written'] | null>(null);
  const [note, setNote] = useState(initialNote);
  const [error, setError] = useState<string | null>(null);
  const [staleFacts, setStaleFacts] = useState<string[] | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const onlineWaitRef = useRef<AbortController | null>(null);
  useEffect(() => () => onlineWaitRef.current?.abort(), []);

  const { span: askedSpan, blocker: askedBlocker } = getChangeSpan(from, {
    today,
    days,
    presetDayKey,
  });
  const isUnchanged = candidate !== null && isSamePayload(current, candidate);
  // A goal or envelope idle today and in every later stretch moves no money whatever changes; a funded stretch ahead keeps the full flow.
  const isIdleThroughout =
    isIdleItem(candidate ?? current) &&
    getVersionStretches<OpenVersion, ItemPayload>(
      allVersions,
      itemId,
      today,
    ).every(({ payload }) => isIdleItem(payload));
  const isMoneyless =
    candidate !== null &&
    !isUnchanged &&
    (isIdleThroughout || isMoneylessChange(current, candidate));
  const span: ChangeSpan | null = isMoneyless
    ? { kind: 'version', effectiveFrom: today, effectiveUntil: null }
    : askedSpan;
  const spanBlocker = isMoneyless ? null : askedBlocker;
  const isLinkable =
    LINKABLE_KINDS.includes(kind) && span?.kind === 'version' && !isMoneyless;
  const getDayPayload = (dayKey: string | null) =>
    openDays.find(({ id }) => id === dayKey)?.override.payloads?.[itemId];
  // A form opened on a day with its own payload shows that day, so what it changes goes onto the ongoing plan alone.
  const isDayForm = getDayPayload(presetDayKey) !== undefined;
  /** What the change is measured from and writes, for one answer to when it starts. */
  const getPair = (answered: ChangeSpan | null) => {
    if (candidate === null) return { current, candidate };
    if (answered?.kind === 'day')
      return rebaseChange(
        getDayPayload(answered.day.dayKey) ?? current,
        current,
        candidate,
      );
    const ongoing =
      isDayForm && answered
        ? resolveVersion(allVersions, itemId, answered.effectiveFrom)?.payload
        : undefined;
    return rebaseChange<ItemPayload>(
      (ongoing as ItemPayload | undefined) ?? current,
      current,
      candidate,
    );
  };
  const pair = getPair(span);
  const effectiveFrom =
    span?.kind === 'version'
      ? span.effectiveFrom
      : span?.kind === 'day'
        ? span.day.on
        : null;
  const summaryText =
    pair.candidate === null
      ? ''
      : describeChange(
          pair.current,
          pair.candidate,
          getCardNamer(allCards),
          (groupId) =>
            groups.find(({ item }) => item.id === groupId)?.version.payload
              .name ??
            newGroup?.name ??
            'a group',
          (fundedBy) => describePayChoice(fundedBy, resolvedPlan, true),
          (accountId) =>
            allAccounts.find((account) => account.id === accountId)?.name ??
            ACCOUNT_WORDS.payFromNone,
        );

  // An edit opened from an income day's screen asks when it starts in its own step, between the form and the reason.
  const presetDay = days.find(({ dayKey }) => dayKey === presetDayKey) ?? null;
  const asksWhen =
    !asksStartInForm &&
    planAhead === null &&
    startFrom.choice !== 'date' &&
    startFrom.choice !== 'stretch' &&
    !isMoneyless &&
    getFromWhenOptions({
      kind,
      days,
      presetDayKey,
      today,
      isPlanning: false,
    }).length > 1;
  const setStep = (next: ChangeStep) => {
    const target =
      next === 'reason' && step === 'form' && asksWhen ? 'when' : next;
    reviewedRef.current = target === 'reason' ? (plan?.written ?? null) : null;
    setStaleFacts(null);
    setStepState(target);
  };
  /** Moves the start from the review step; a change that lasts a while or is for one day keeps its own answer. */
  const startOn =
    from.choice === 'stretch' || from.choice === 'dayOnly'
      ? undefined
      : (on: number) => {
          // The plan last reviewed was for the old start.
          reviewedRef.current = null;
          setFrom((value) => ({
            ...value,
            choice: 'date',
            date: toDateInputValue(on),
          }));
        };
  const pickWhen = (choice: FromWhenValue['choice']) => {
    setFrom((value) => ({ ...value, choice }));
    setHasPickedWhen(true);
  };
  const getPlan = (versions: readonly OpenVersion[]) =>
    pair.candidate === null || span?.kind !== 'version'
      ? null
      : planStretches<OpenVersion, ItemPayload>(
          versions,
          itemId,
          span,
          pair.current,
          pair.candidate,
        );
  const plan = isUnchanged ? null : getPlan(allVersions);
  /** The days later changes start on that this answer would replace. */
  const getReplacedOn = (value: FromWhenValue) => {
    const answered = getChangeSpan(value, { today, days, presetDayKey }).span;
    if (isUnchanged || candidate === null || answered?.kind !== 'version')
      return [];
    return planStretches<OpenVersion, ItemPayload>(
      allVersions,
      itemId,
      answered,
      getPair(answered).current,
      getPair(answered).candidate as ItemPayload,
    ).replaced.map((change) => change.effectiveFrom);
  };

  // A change from a day on means that day too, though it keeps its own payload.
  const getTaken = (written: readonly VersionStretch<ItemPayload>[]) => {
    if (!candidate || span?.kind !== 'version') return [];
    return listTakenDays(days, span, presetDayKey).flatMap(
      ({ on, payLineId, sourceId, dayKey }) => {
        const stored = openDays.find(({ id }) => id === dayKey)?.override;
        if (!stored || !keepsForItem(stored, itemId)) return [];
        const own = stored.payloads[itemId];
        const change = {
          day: { payLineId, sourceId, expectedOn: on },
          itemId,
          current: current as EnvelopeSealed | GoalSealed,
          candidate: candidate as EnvelopeSealed | GoalSealed,
          planned: (written.find((stretch) => isWithin(stretch, on))?.payload ??
            resolveVersion(allVersions, itemId, on)?.payload ??
            current) as EnvelopeSealed | GoalSealed,
        };
        const payload = own
          ? takeOnDay(own, change.current, change.candidate, change.planned)
          : null;
        return [{ change, preview: { dayKey, itemId, payload } }];
      },
    );
  };
  const taken = isUnchanged ? [] : getTaken(plan?.written ?? []);

  const baseJson =
    isUnchanged || isMoneyless
      ? null
      : getChangeJson(
          itemId,
          kind,
          pair.candidate,
          span,
          plan,
          clearsPins && span?.kind === 'version'
            ? {
                billId: itemId,
                from: span.effectiveFrom,
                until: span.effectiveUntil,
              }
            : undefined,
          taken.map(({ preview }) => preview),
        );
  const choices = useChangeChoices({
    itemId,
    kind,
    baseJson,
    changeKey:
      pair.candidate === null ? null : JSON.stringify([itemId, pair.candidate]),
    span,
    today,
  });
  const changeJson = choices.getMergedJson();
  const replaced = isMoneyless ? [] : (plan?.replaced ?? []);
  const [warningBox, setWarningBox] = useState<HTMLElement | null>(null);
  const {
    text: warningText,
    hint: warningHint,
    holds,
    isStale: isHoldsStale,
    error: holdsError,
    retry: retryHolds,
  } = useWarningHint(changeJson, warningBox);
  const getSummary = (name: string) => {
    const words = summaryText || 'Updated';
    if (isMoneyless) return `${name}: ${words}.`;
    if (span?.kind === 'day') {
      return `${name}: ${words}, for ${formatDateOrdinalUTC(span.day.on)} only.`;
    }
    if (span?.kind === 'version' && span.effectiveUntil !== null) {
      return `${name}: ${words}, from ${formatDateOrdinalUTC(span.effectiveFrom)} through ${formatDateOrdinalUTC(span.effectiveUntil - DAY_MS)}, then it goes back.`;
    }
    return `${name}: ${words}, starting ${formatDateOrdinalUTC(span?.kind === 'version' ? span.effectiveFrom : today)}.`;
  };

  const refuseOffline = () => {
    onlineWaitRef.current?.abort();
    if (navigator.onLine) return false;
    onlineWaitRef.current = new AbortController();
    window.addEventListener(
      'online',
      () =>
        addToast({
          title: CHANGE_WORDS.backOnline,
          description: CHANGE_WORDS.saveNow,
          type: 'info',
        }),
      { once: true, signal: onlineWaitRef.current.signal },
    );
    addToast({
      title: CHANGE_WORDS.offline,
      description: CHANGE_WORDS.keepOpen,
      type: 'info',
    });
    return true;
  };

  const save = async (reason: string | null) => {
    if (isSavingRef.current || !user || candidate === null || span === null)
      return;
    onlineWaitRef.current?.abort();
    const carry =
      span.kind !== 'version' || changeJson === null
        ? null
        : previewOverrideCarry(
            {
              items: store.getState().runway.items,
              versions: store.getState().runway.versions,
              openDays: store.getState().runway.days,
              today,
              settledKey: selectSettledKey(store.getState()),
            },
            JSON.parse(changeJson) as PreviewChange,
          );
    // A transaction fails offline rather than queueing, and saving unasked on reconnect would miss
    // later edits.
    const needsServer = needsConnection({
      isOneDay: span.kind === 'day',
      isEvent: kind === 'horizon',
      isLinked: isLinkable && eventId !== null,
      hasFollowUp: afterSave !== undefined || hasKeptInChange,
      carried: carry?.carried.length ?? 0,
      takenDays: taken.length,
    });
    if (needsServer && refuseOffline()) return;
    isSavingRef.current = true;
    setError(null);
    setStaleFacts(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const summary = getSummary(candidate.name);
      if (span.kind === 'day') {
        await saveDayOverride(
          user.uid,
          encryption,
          {
            payLineId: span.day.payLineId,
            sourceId: span.day.sourceId,
            expectedOn: span.day.on,
          },
          (existing) => ({
            ...existing,
            payloads: {
              ...existing.payloads,
              [itemId]: rebaseChange<ItemPayload>(
                existing.payloads[itemId] ?? current,
                current,
                candidate,
              ).candidate as EnvelopeSealed | GoalSealed,
            },
          }),
          { itemId, summary, note: reason },
        );
      } else {
        const state = store.getState();
        const written = getPlan(state.runway.versions)?.written;
        const reviewed = reviewedRef.current ?? plan?.written;
        if (!isSameValue(written, reviewed)) {
          setError(CHANGE_WORDS.changedWhileReviewing);
          setStaleFacts(describeStale(reviewed ?? [], written ?? []));
          reviewedRef.current = written ?? null;
          return;
        }
        const event = isLinkable
          ? selectAllHorizonItems(state, today).find(
              ({ item }) => item.id === eventId,
            )
          : undefined;
        if (
          isLinkable &&
          eventId !== null &&
          event?.version.payload.state !== 'open'
        ) {
          setError(PART_OF_WORDS.eventGone);
          setEventId(null);
          setStep('form');
          return;
        }
        await changeItem(user.uid, encryption, {
          itemId,
          kind,
          link: event
            ? {
                eventId: event.item.id,
                horizon: event.version.payload,
                baseVersionId: event.version.id,
                on: today,
                summary: PART_OF_WORDS.linkedLine(
                  candidate.name,
                  summaryText || 'Updated',
                  formatDateOrdinalUTC(span.effectiveFrom),
                  event.version.payload.name,
                ),
              }
            : null,
          payload: pair.candidate ?? candidate,
          newGroup,
          summary,
          note: reason,
          effectiveFrom: span.effectiveFrom,
          effectiveUntil: span.effectiveUntil,
          changeEffectiveFrom: isMoneyless ? null : span.effectiveFrom,
          stretches: written,
          dayEdits: taken.map(({ change }) => change),
          baseVersionId:
            kind === 'horizon'
              ? selectHorizonVersionId(state, itemId, today)
              : undefined,
        });
        if (carry !== null && carry.carried.length > 0) {
          const moves = carry.carried.map(({ from, to }) => ({
            fromId: from.id,
            fromOn: from.expectedOn,
            to: {
              payLineId: to.payLineId,
              sourceId: to.sourceId,
              expectedOn: to.on,
            },
          }));
          const tellFailed = (failedOn: number[]) => {
            if (failedOn.length === 0) return;
            const dates = failedOn.map(formatDateOrdinalUTC);
            const named =
              dates.length <= 3
                ? dates.join(', ').replace(/, ([^,]*)$/, ' and $1')
                : `${dates.slice(0, 2).join(', ')} and ${dates.length - 2} more`;
            addToast({
              title: CARRY_WORDS.failedTitle(failedOn.length),
              description: CARRY_WORDS.failedBody(named),
              type: 'error',
            });
          };
          void carryDayOverrides(user.uid, encryption, moves)
            .then(({ failedOn }) => tellFailed(failedOn))
            .catch((carryError: unknown) => {
              console.error('Moving day choices failed', carryError);
              tellFailed(moves.map((move) => move.fromOn));
            });
        }
      }
      if (span.kind === 'version') {
        for (const edit of choices.sideEdits) {
          const words = `${edit.name}: ${describeSide(edit)}, with the change to ${candidate.name}.`;
          try {
            await changeItem(user.uid, encryption, {
              itemId: edit.itemId,
              kind: edit.kind,
              link: null,
              payload: edit.candidate,
              newGroup: null,
              summary: words,
              note: reason,
              effectiveFrom: span.effectiveFrom,
              effectiveUntil: span.effectiveUntil,
              changeEffectiveFrom: span.effectiveFrom,
              stretches: choices.planSide(
                edit,
                store.getState().runway.versions,
                span,
                edit.pick,
              )?.written,
            });
          } catch (sideError) {
            addToast({
              title: CHANGE_GIVES_WORDS.sideFailed(edit.name),
              description: getErrorMessage(
                sideError,
                CHANGE_GIVES_WORDS.sideFailedDetail,
              ),
              type: 'error',
            });
          }
        }
      }
      if (afterSave) {
        const follow = async () => {
          try {
            const done = await afterSave(
              span.kind === 'version' ? span.effectiveFrom : today,
              span.kind === 'version' ? span.effectiveUntil : null,
            );
            if (done && done.cleared.length > 0) {
              const { cleared, billId, billName } = done;
              addToast({
                title: PAY_SHARE_WORDS.pinsClearedToast(
                  billName,
                  cleared.length,
                ),
                type: 'success',
                duration: UNDO_WINDOW_MS,
                action: {
                  label: PAY_SHARE_WORDS.undoPins,
                  onClick: () =>
                    void restoreBillPins(
                      user.uid,
                      encryption,
                      billId,
                      billName,
                      cleared,
                    ).catch((undoError: unknown) =>
                      addToast({
                        title: PAY_SHARE_WORDS.undoFailed,
                        description: getErrorMessage(undoError, ''),
                        type: 'error',
                      }),
                    ),
                },
              });
            }
          } catch (afterError) {
            addToast({
              title: CHANGE_WORDS.savedButStale,
              description: getErrorMessage(afterError, ''),
              type: 'error',
            });
          }
        };
        await settleQueuedWrite(follow(), { isQueued: false });
      }
      onDone();
    } catch (saveError) {
      setError(
        getErrorMessage(
          saveError,
          'This change did not save. Nothing was changed.',
        ),
      );
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  const dateBlocker = !hasPickedWhen
    ? CHANGE_WORDS.whenBlocker
    : (spanBlocker ??
      (span?.kind === 'day' && candidate !== null
        ? getDayOnlyBlocker(kind, pair.current, pair.candidate as ItemPayload)
        : null));
  const getBlocker = (formBlocker: string | null) => {
    if (formBlocker !== null) return formBlocker;
    if (spanBlocker !== null) return spanBlocker;
    if (isUnchanged) return CHANGE_WORDS.unchanged;
    if (span?.kind === 'day' && candidate !== null)
      return getDayOnlyBlocker(
        kind,
        pair.current,
        pair.candidate as ItemPayload,
      );
    return null;
  };

  return {
    refuseOffline,
    kind,
    current: pair.current,
    candidate: pair.candidate,
    warningHint,
    warningText,
    setWarningBox,
    holds,
    isHoldsStale,
    holdsError,
    retryHolds,
    getBlocker,
    from,
    setFrom,
    startOn,
    initialFrom: startFrom,
    isPlanning: planAhead !== null,
    step,
    setStep,
    asksWhen,
    presetDay,
    hasPickedWhen,
    pickWhen,
    dateBlocker,
    note,
    setNote,
    error,
    staleFacts,
    isSaving,
    effectiveFrom,
    span,
    changeJson,
    choices,
    days,
    presetDayKey,
    isUnchanged,
    isMoneyless,
    isIdleThroughout,
    isLinkable,
    eventId,
    setEventId,
    replaced,
    getReplacedOn,
    summaryText,
    today,
    save,
  };
}

export type ChangeFlow = ReturnType<typeof useChangeFlow>;
