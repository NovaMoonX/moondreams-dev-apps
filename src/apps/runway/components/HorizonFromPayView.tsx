import { useDeferredValue, useMemo, useState, type RefObject } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check, X } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import AmountHero from '@/components/AmountHero';
import BackLink from '@/components/BackLink';
import ClearOfFooter from '@/components/ClearOfFooter';
import ModalFooterActions from '@/components/ModalFooterActions';
import DebugDetails from '@/components/DebugDetails';
import ShowMoreButton from '@/components/ShowMoreButton';
import { useAuth } from '@/hooks/useAuth';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import {
  centsToInputValue,
  formatCents,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import {
  ActionSection,
  ActionTitle,
} from '@apps/runway/components/ActionSection';
import { formatRange } from '@apps/runway/utils/rangeText';
import EffectPreview from '@apps/runway/components/EffectPreview';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import {
  HORIZON_WORDS,
  MAX_PURCHASE_CENTS,
  PAY_SHARE_WORDS,
  SET_AMOUNTS_WORDS,
} from '@apps/runway/constants';
import CoverFromSheet from '@apps/runway/components/CoverFromSheet';
import type { ComingDay } from '@apps/runway/engine/comingDays';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { saveHorizonFromPay } from '@apps/runway/store/actions/dayActions';
import {
  previewHorizonPut,
  type PreviewChange,
  type PreviewInputs,
} from '@apps/runway/store/selectors/previewSelectors';
import { selectLookahead } from '@apps/runway/store/selectors/lookaheadSelectors';
import {
  selectBillProgress,
  selectDraftHeldByItem,
  selectRefillWaitingIds,
  selectSettledKey,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import { todayAsUtcDate } from '@apps/runway/engine/dates';

const MAX_PAYS_SHOWN = 12;
const PAYS_FIRST_SHOWN = 4;

interface HorizonFromPayViewProps {
  itemId: string;
  name: string;
  /** The coming pays the person can pick from. */
  days: readonly ComingDay[];
  initialDayKey?: string | null;
  /** An amount to start the field on; the person can change it. */
  initialCents?: number | null;
  onBack: () => void;
  onDone: () => void;
  onClose?: () => void;
  /** Filled with this view's guarded close while it is open, for the sheet's own close. */
  closeRef?: RefObject<(() => void) | null>;
}

/** What one coming pay puts toward a Horizon item on top of its costs: both doors (the item's "Put more toward it" and a pay's "Add to this pay") end here, with one write. */
function HorizonFromPayView({
  itemId,
  name,
  days,
  initialDayKey = null,
  initialCents = null,
  onBack,
  onDone,
  onClose,
  closeRef,
}: HorizonFromPayViewProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const mask = useMaskedText();
  const { isHidden } = useValuesHidden();
  const shown = useMemo(() => days.slice(0, MAX_PAYS_SHOWN), [days]);
  const [openingDayKey] = useState<string | null>(
    initialDayKey ?? (shown.length === 1 ? shown[0].dayKey : null),
  );
  const [dayKey, setDayKey] = useState<string | null>(openingDayKey);
  const day = shown.find((entry) => entry.dayKey === dayKey) ?? null;
  const previous = useAppSelector((state) =>
    dayKey === null
      ? undefined
      : state.runway.days.find((entry) => entry.id === dayKey)?.override
          .horizonCents?.[itemId],
  );
  const [openingAmount] = useState(() =>
    initialCents === null || isHidden ? '' : centsToInputValue(initialCents),
  );
  const [amount, setAmount] = useState(openingAmount);
  const [isSaving, setIsSaving] = useState(false);
  const [covering, setCovering] = useState<number | null>(null);
  const isDirty = amount !== openingAmount || dayKey !== openingDayKey;
  const requestBack = useDiscardGuard({
    isDirty,
    isBusy: isSaving,
    onClose: onBack,
  });

  useDiscardGuard({
    isDirty,
    isBusy: isSaving,
    onClose: onClose ?? onBack,
    closeRef: covering === null ? closeRef : undefined,
  });

  const [isAllShown, setIsAllShown] = useState(false);
  const [error, setError] = useState<{ line: string; raw: string } | null>(
    null,
  );
  const items = useAppSelector((state) => state.runway.items);
  const versions = useAppSelector((state) => state.runway.versions);
  const openDays = useAppSelector((state) => state.runway.days);
  const stance = useAppSelector(selectStance);
  const heldByItem = useAppSelector(selectDraftHeldByItem);
  const walkedBefore = useAppSelector((state) =>
    selectLookahead(state, todayAsUtcDate()),
  );
  const waitingIds = useAppSelector(selectRefillWaitingIds);
  const settledKey = useAppSelector(selectSettledKey);
  const billProgress = useAppSelector(selectBillProgress);

  const parsed = parseMoneyToCents(amount);
  const target =
    parsed !== null && parsed >= 0 && parsed <= MAX_PURCHASE_CENTS
      ? parsed
      : null;
  const current = previous ?? 0;
  const settledTarget = useDeferredValue(target);
  const probeCents =
    settledTarget !== null && settledTarget > 0 ? settledTarget : 1;
  const roomByDay = useMemo(() => {
    const inputs: PreviewInputs = {
      items,
      versions,
      openDays,
      stance,
      today: todayAsUtcDate(),
      heldByItem,
      waitingIds,
      settledKey,
      billProgress,
      walkedBefore,
    };
    return Object.fromEntries(
      shown.map((entry) => [
        entry.dayKey,
        previewHorizonPut(inputs, {
          kind: 'dayHorizon',
          day: {
            dayKey: entry.dayKey,
            payLineId: entry.payLineId,
            sourceId: entry.sourceId,
            on: entry.on,
          },
          itemId,
          cents: probeCents,
        }).putCents,
      ]),
    ) as Record<string, number>;
  }, [
    items,
    versions,
    openDays,
    stance,
    heldByItem,
    waitingIds,
    settledKey,
    billProgress,
    walkedBefore,
    shown,
    itemId,
    probeCents,
  ]);
  const room = day === null ? null : (roomByDay[day.dayKey] ?? null);
  const isSettled = target === settledTarget;
  const hasNoRoom = target !== null && target > 0 && isSettled && room === 0;
  const putCents =
    target !== null && target > 0 && isSettled && room !== null && room > 0
      ? Math.min(target, room)
      : target;
  const changeJson =
    day !== null && settledTarget !== null && settledTarget !== current
      ? JSON.stringify({
          kind: 'dayHorizon',
          day: {
            dayKey: day.dayKey,
            payLineId: day.payLineId,
            sourceId: day.sourceId,
            on: day.on,
          },
          itemId,
          cents: settledTarget,
        } satisfies PreviewChange)
      : null;
  const getBlocker = () => {
    if (day === null) return HORIZON_WORDS.putPayNeedsDay;
    if (target === null || (target === 0 && previous === undefined))
      return HORIZON_WORDS.putPayNeedsAmount;
    if (hasNoRoom) return HORIZON_WORDS.putPayNoRoom(name);
    return target === current || putCents === current
      ? HORIZON_WORDS.putPayUnchanged
      : null;
  };
  const blocker = getBlocker();

  const partialNote =
    target !== null && putCents !== null && putCents > 0 && putCents < target
      ? HORIZON_WORDS.putPayPartialNote(
          formatCents(putCents),
          formatCents(target),
        )
      : null;
  const pickedIndex = shown.findIndex((entry) => entry.dayKey === dayKey);
  const shownCount =
    isAllShown || pickedIndex >= PAYS_FIRST_SHOWN
      ? shown.length
      : PAYS_FIRST_SHOWN;

  const save = async (takeOff = false) => {
    const written = takeOff ? 0 : putCents;
    if (!user || day === null || written === null) return;
    if (!takeOff && blocker !== null) return;
    if (isSaving) return;
    setError(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const dayRef = {
        payLineId: day.payLineId,
        sourceId: day.sourceId,
        expectedOn: day.on,
      };
      const date = formatDateOrdinalUTC(day.on);
      const summaryOf = (cents: number) =>
        cents > 0
          ? HORIZON_WORDS.putPaySummary(name, formatCents(cents), date)
          : HORIZON_WORDS.putPayRemovedSummary(name, date);
      await saveHorizonFromPay(user.uid, encryption, dayRef, itemId, written, {
        itemId,
        summary: summaryOf(written),
        note: null,
      });
      addToast({
        title: mask(
          written > 0
            ? HORIZON_WORDS.putPayDone(formatCents(written), name, date)
            : HORIZON_WORDS.putPayRemovedDone(name, date),
        ),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: PAY_SHARE_WORDS.undo,
          onClick: () =>
            void saveHorizonFromPay(
              user.uid,
              encryption,
              dayRef,
              itemId,
              current,
              { itemId, summary: summaryOf(current), note: null },
            ).catch((undoError: unknown) =>
              addToast({
                title: PAY_SHARE_WORDS.undoFailed,
                description: getErrorMessage(undoError, ''),
                type: 'error',
              }),
            ),
        },
      });
      onDone();
    } catch (saveError) {
      setError({
        line: PAY_SHARE_WORDS.saveFailed,
        raw: getErrorMessage(saveError, PAY_SHARE_WORDS.saveFailed),
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (covering !== null) {
    return (
      <CoverFromSheet
        isAsked
        host={{ onClose: onClose ?? onBack, closeRef, isDirty }}
        target={{ id: itemId, name, cents: covering }}
        onClose={() => setCovering(null)}
        onCovered={onDone}
      />
    );
  }

  return (
    <div className='flex flex-1 flex-col gap-3 [&_.form-footer]:mt-auto'>
      <BackLink onBack={requestBack} />
      <ActionTitle>{HORIZON_WORDS.putPayTitle(name)}</ActionTitle>
      {shown.length === 0 ? (
        <p className='text-muted-foreground text-sm'>
          {HORIZON_WORDS.putPayNone}
        </p>
      ) : (
        <>
          {shown.length > 1 && (
            <ActionSection caption={HORIZON_WORDS.putPayWhich}>
              <ul
                aria-label={HORIZON_WORDS.putPayPicks}
                className='border-border bg-card divide-border divide-y overflow-hidden rounded-2xl border'
              >
                {shown.slice(0, shownCount).map((entry) => {
                  const isChosen = entry.dayKey === dayKey;
                  const isFull = roomByDay[entry.dayKey] === 0;
                  return (
                    <li key={entry.dayKey}>
                      <Button
                        type='button'
                        variant='tertiary'
                        aria-pressed={isChosen}
                        className={join(
                          'text-foreground! h-auto w-full justify-between gap-3 rounded-none px-3! py-2.5! text-left font-normal whitespace-normal',
                          isChosen && 'bg-accent!',
                        )}
                        onClick={() => setDayKey(entry.dayKey)}
                      >
                        <span className='min-w-0 flex-1 text-[15px] break-words'>
                          {mask(
                            HORIZON_WORDS.putPayChoice(
                              formatDateOrdinalUTC(entry.on),
                              entry.payLineName,
                              formatRange(entry.amount),
                            ),
                          )}
                          {isFull && (
                            <span className='text-muted-foreground'>
                              {` \u00B7 ${HORIZON_WORDS.putPayNoRoomTag}`}
                            </span>
                          )}
                        </span>
                        <span
                          aria-hidden='true'
                          className={join(
                            'grid size-5 shrink-0 place-items-center rounded-full border',
                            isChosen
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border',
                          )}
                        >
                          {isChosen && <Check className='size-3.5' />}
                        </span>
                      </Button>
                    </li>
                  );
                })}
              </ul>
              {shown.length > shownCount && (
                <ShowMoreButton onClick={() => setIsAllShown(true)}>
                  {HORIZON_WORDS.putPayShowAll}
                </ShowMoreButton>
              )}
            </ActionSection>
          )}
          <ClearOfFooter>
            <AmountHero
              label={HORIZON_WORDS.putPayAmount}
              value={amount}
              onChange={setAmount}
              disabled={isSaving}
            />
          </ClearOfFooter>
          <EffectPreview changeJson={changeJson} isStandingQuiet />
          {target !== null && target > 0 && (
            <Button
              type='button'
              variant='tertiary'
              className='min-h-10 w-full'
              disabled={isSaving}
              onClick={() => setCovering(target)}
            >
              {SET_AMOUNTS_WORDS.fromNow}
            </Button>
          )}
          {previous !== undefined && previous > 0 && (
            <ActionGroup>
              <ActionRow
                isGrouped
                isDestructive
                icon={<X />}
                label={HORIZON_WORDS.putPayTakeOff}
                isDisabled={isSaving}
                onClick={() => void save(true)}
              />
            </ActionGroup>
          )}
        </>
      )}
      <ModalFooterActions
        note={
          error !== null ? (
            <>
              <span>{error.line}</span>
              <DebugDetails className='mt-2' message={error.raw} />
            </>
          ) : shown.length === 0 ? null : (
            (blocker ?? partialNote)
          )
        }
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
            className='min-w-0 flex-1 max-sm:px-3'
            loading={isSaving}
            disabled={isSaving || blocker !== null}
            onClick={() => void save()}
          >
            <span className='truncate'>
              {target === 0
                ? HORIZON_WORDS.putPayRemove
                : putCents === null
                  ? HORIZON_WORDS.putPayEmpty
                  : mask(HORIZON_WORDS.putPayAction(formatCents(putCents)))}
            </span>
          </Button>
        }
      />
    </div>
  );
}

export default HorizonFromPayView;
