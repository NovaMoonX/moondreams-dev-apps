import { useEffect, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { CalendarX, ChevronRight, CircleDashed, Undo2 } from 'lucide-react';

import ModalFooterActions from '@/components/ModalFooterActions';
import SensitiveValue from '@/components/SensitiveValue';
import Subview from '@/components/Subview';
import TickMark from '@/components/TickMark';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import DebugDetails from '@/components/DebugDetails';
import { useAuth } from '@/hooks/useAuth';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import { ActionSection } from '@apps/runway/components/ActionSection';
import CoverFromPlaces, {
  CoverSetAmounts,
} from '@apps/runway/components/CoverFromPlaces';
import CoverFromSheet from '@apps/runway/components/CoverFromSheet';
import ItemBadge from '@apps/runway/components/ItemBadge';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  CONFIRM_WORDS,
  COVER_FROM_WORDS,
  MISSED_PAY_WORDS,
  MOVE_WORDS,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import type { ListedDay } from '@apps/runway/engine/depositDays';
import {
  useCoverMoves,
  useCoverPlaces,
  type CoverTarget,
} from '@apps/runway/hooks/useCoverMoves';
import { useRecordedEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  toNotArrivedStep,
  toPutBackStep,
  asDayStepRace,
} from '@apps/runway/store/actions/dayActions';
import {
  selectBalances,
  selectPlanWithoutPay,
} from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectBills,
  selectIsMovesLoaded,
  selectIsRecordsReady,
  selectResolvedPlan,
} from '@apps/runway/store/selectors/runwaySelectors';
import { selectComingDraft } from '@apps/runway/store/selectors/lookaheadSelectors';

import {
  getCoverState,
  getTakes,
  NO_COVER_CHOICE,
  type CoverChoice,
} from '@apps/runway/utils/coverChoice';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import { getMissedPay, getStillSetAside } from '@apps/runway/utils/missedPay';
import { isAnythingLate } from '@apps/runway/utils/lookaheadText';
import { isOfflineFailure } from '@apps/runway/utils/offlineText';
import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import {
  isMovedToCover,
  setMovedToCover,
} from '@apps/runway/utils/movedToCover';
import { getOneTimePayIds } from '@apps/runway/utils/payFrom';

interface NotArrivedViewProps {
  day: ListedDay;
  onClose: () => void;
  /** Where Back goes when nothing was recorded; closes the page otherwise. */
  onBack?: () => void;
  /** Opened from somewhere other than the day's own page. */
  isOverlay?: boolean;
}

interface NeededRow extends CoverTarget {
  detail: string;
  emoji: string | null;
}

interface CoveredRow {
  key: string;
  name: string;
  detail: string;
  isLate: boolean;
  isPartly: boolean;
}

// The skipped page can open while the toast's Undo is still live: it takes the toast's place, money and all.
const justPlanned = new Map<
  string,
  {
    toastId: string;
    expiresAt: number;
    hasMoved: boolean;
    undo: Awaited<ReturnType<ReturnType<typeof useCoverMoves>>>;
  }
>();

const rememberPlanned = (
  key: string,
  entry: Omit<NonNullable<ReturnType<typeof justPlanned.get>>, 'expiresAt'>,
) => {
  justPlanned.set(key, { ...entry, expiresAt: Date.now() + UNDO_WINDOW_MS });
  window.setTimeout(() => {
    if (justPlanned.get(key)?.toastId === entry.toastId) {
      justPlanned.delete(key);
    }
  }, UNDO_WINDOW_MS);
};

/** A pay that is not coming: what is already covered, what still needs money before the next one, where that comes from, and then the day comes off the plan. */
function NotArrivedView({
  day,
  onClose,
  onBack = onClose,
  isOverlay = false,
}: NotArrivedViewProps) {
  const { user } = useAuth();
  const { addToast, removeToast } = useToast();
  const today = todayAsUtcDate();
  const isSkipped = day.status === 'notArrived';
  const plannedKey = `${user?.uid}:${day.dayKey}`;
  const view = useAppSelector((state) =>
    selectComingDraft(state, day.dayKey, today),
  );
  const { comingDays, payments, cover, freeCents } = useAppSelector((state) =>
    selectPlanWithoutPay(state, day.dayKey),
  );
  const bills = useAppSelector((state) => selectBills(state, today));
  const hasMoney = useAppSelector((state) => selectBalances(state).hasMoney);
  const items = useAppSelector((state) => state.runway.items);
  const plan = useAppSelector((state) => selectResolvedPlan(state, today));
  const isReady = useAppSelector(
    (state) => selectIsRecordsReady(state) && selectIsMovesLoaded(state),
  );
  const emojiOf = useRecordedEmojiResolver();
  const moveCover = useCoverMoves();
  const [choice, setChoice] = useState<CoverChoice>(NO_COVER_CHOICE);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [frozen, setFrozen] = useState<{
    needed: NeededRow[];
    covered: CoveredRow[];
  } | null>(null);
  const [shortFix, setShortFix] = useState<CoverTarget | null>(null);
  const [isSetting, setIsSetting] = useState(false);

  const billFacts = useBillFillFacts(today, null);
  const lookahead = useDeferredLookahead(today, isReady);
  const {
    nextOn,
    until,
    bills: missedBills,
  } = getMissedPay(
    day,
    comingDays,
    payments,
    cover,
    today,
    hasMoney ? freeCents : null,
    billFacts,
  );
  const isOneTime = getOneTimePayIds(plan).has(day.payLineId);
  const names = new Map(
    bills.map(({ item, version }) => [
      item.id,
      {
        name: version.payload.name,
        emoji: version.payload.emoji,
      },
    ]),
  );
  const due = missedBills.filter(({ id }) => names.has(id));
  const kinds = new Map(items.map((item) => [item.id, item.kind]));
  const lines = view?.draft.lines.filter((line) => line.cents > 0) ?? [];
  const otherNeeds = lines.flatMap((line) => {
    const isEnvelope =
      kinds.get(line.itemId) === 'envelope' && line.tier === 'must';
    const costDueOn = line.cost?.dueOn ?? null;
    const isCost = costDueOn !== null && costDueOn < until;
    const itemView = view?.items[line.itemId];
    if (isSkipped || itemView === undefined || (!isEnvelope && !isCost)) {
      return [];
    }
    return [
      {
        id: line.itemId,
        name: itemView.name,
        emoji: emojiOf(itemView.emoji, line.itemId),
        cents: line.cents,
        detail: isCost
          ? MISSED_PAY_WORDS.due(formatDateOrdinalUTC(costDueOn))
          : MISSED_PAY_WORDS.perPay,
      },
    ];
  });
  const toBillRow = ({ id, dueOn, shortCents }: (typeof due)[number]) => ({
    id,
    name: names.get(id)?.name ?? '',
    emoji: emojiOf(names.get(id)?.emoji ?? null, id),
    cents: shortCents,
    detail: MISSED_PAY_WORDS.due(formatDateOrdinalUTC(dueOn)),
  });
  const billNeeds = due
    .filter((entry) => entry.shortCents > 0 && entry.isReachable)
    .map(toBillRow);
  // Still short, but only marking it paid or moving its date helps.
  const outOfReach = due.filter(
    (entry) => entry.shortCents > 0 && !entry.isReachable,
  );
  const needed: NeededRow[] =
    frozen?.needed ??
    [...billNeeds, ...otherNeeds].reduce<NeededRow[]>(
      (rows, row) =>
        rows.some((entry) => entry.id === row.id)
          ? rows.map((entry) =>
              entry.id === row.id
                ? { ...entry, cents: entry.cents + row.cents }
                : entry,
            )
          : [...rows, row],
      [],
    );
  const isLateDue = (id: string, dueOn: number) =>
    dueOn < today && dueOn >= (billFacts.sinceByBill[id] ?? 0);
  const covered: CoveredRow[] =
    frozen?.covered ??
    [
      ...getStillSetAside(day, payments, billFacts.sinceByBill)
        .filter(({ id }) => names.has(id))
        .map((entry) => ({ ...entry, coveredBy: 'setAside' as const })),
      ...due.filter(
        (entry) =>
          entry.shortCents === 0 ||
          entry.heldCents > 0 ||
          entry.coveredCents > 0,
      ),
    ].map((entry) => {
      const { id, dueOn, coveredBy } = entry;
      const shortCents = 'shortCents' in entry ? entry.shortCents : 0;
      const heldCents = 'heldCents' in entry ? entry.heldCents : 0;
      const freeCents = 'coveredCents' in entry ? entry.coveredCents : 0;
      const totalCents =
        payments[id]?.find((payment) => payment.dueOn === dueOn)?.totalCents ??
        0;
      const isLate = coveredBy !== 'paid' && isLateDue(id, dueOn);
      const isPartHeld = heldCents > 0 && heldCents < totalCents;
      return {
        key: `${id}_${dueOn}`,
        name: names.get(id)?.name ?? '',
        isLate,
        isPartly: shortCents > 0,
        detail: MISSED_PAY_WORDS.coveredBill(
          formatDateOrdinalUTC(dueOn),
          coveredBy,
          isLate,
          isPartHeld ? formatCentsShort(heldCents) : null,
          shortCents > 0 && freeCents > 0 ? formatCentsShort(freeCents) : null,
        ),
      };
    });
  const laterBills = [
    ...new Set(
      lines.flatMap((line) =>
        line.bill !== null && line.bill.dueOn >= until && line.tier === 'must'
          ? [names.get(line.itemId)?.name ?? '']
          : [],
      ),
    ),
  ].filter(Boolean);
  const hasPausedWant = lines.some((line) => line.tier === 'want');
  const need = needed.reduce((sum, row) => sum + row.cents, 0);
  const places = useCoverPlaces(
    today,
    needed.map((row) => row.id),
    freeCents,
  );
  const { amounts, isReady: isChosen } = getCoverState(places, need, choice);
  const takes = choice.isOther || need === 0 ? [] : getTakes(places, amounts);
  const { showOnPlan, showBillOverDay, openDayKey } = useRunwayUrlState();
  const openBill = (itemId: string) => {
    onClose();
    afterBackLayersClose(
      () => void showOnPlan('bills', { itemId, step: 'moveDue' }),
    );
  };
  const isBillDoor = (id: string) =>
    !isSkipped && places.length === 0 && kinds.get(id) === 'bill';
  const untilText = nextOn === null ? null : formatDateOrdinalUTC(nextOn);
  const dayText = formatDateOrdinalUTC(day.on);
  const requestClose = useDiscardGuard({
    isDirty:
      !isSkipped &&
      (choice.picked.length > 0 || choice.custom !== null || choice.isOther),
    onClose: onBack,
    isBusy: isSaving,
  });
  useEffect(() => {
    const planned = justPlanned.get(plannedKey);
    if (isSkipped && planned) removeToast(planned.toastId);
  }, [isSkipped, plannedKey, removeToast]);
  const planned = isSkipped ? justPlanned.get(plannedKey) : undefined;
  const [expiredToastId, setExpiredToastId] = useState<string | null>(null);
  const isUndoLive =
    planned !== undefined && planned.toastId !== expiredToastId;
  const plannedToastId = planned?.toastId;
  const plannedExpiresAt = planned?.expiresAt;
  useEffect(() => {
    if (plannedToastId === undefined || plannedExpiresAt === undefined) return;
    const timer = window.setTimeout(
      () => setExpiredToastId(plannedToastId),
      Math.max(0, plannedExpiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [plannedToastId, plannedExpiresAt]);
  const ref = {
    payLineId: day.payLineId,
    sourceId: day.sourceId,
    expectedOn: day.on,
  };

  const fail = (failure: unknown) =>
    isOfflineFailure(failure)
      ? CONFIRM_WORDS.offline
      : getErrorMessage(asDayStepRace(failure), MOVE_WORDS.failed);

  const putBack = async (undo: Awaited<ReturnType<typeof moveCover>>) => {
    if (!user) return;
    try {
      await undo(
        await toPutBackStep(user.uid, await getRunwayEncryption(user.uid), ref),
      );
      justPlanned.delete(plannedKey);
      setMovedToCover(user.uid, day.dayKey, false);
    } catch (undoError) {
      addToast({ title: fail(undoError), type: 'error' });
    }
  };

  const planAround = async () => {
    if (!user) return;
    setError(null);
    setIsSaving(true);
    setFrozen({ needed, covered });
    try {
      const undo = await moveCover(
        takes,
        needed,
        Object.fromEntries(places.map((place) => [place.id, place.name])),
        await toNotArrivedStep(
          user.uid,
          await getRunwayEncryption(user.uid),
          ref,
        ),
      );
      const toastId = addToast({
        title: MISSED_PAY_WORDS.done,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: MOVE_WORDS.undo,
          onClick: () => void putBack(undo),
        },
      });
      setMovedToCover(user.uid, day.dayKey, takes.length > 0);
      rememberPlanned(plannedKey, {
        toastId,
        hasMoved: takes.length > 0,
        undo,
      });
      onClose();
    } catch (saveError) {
      setFrozen(null);
      setError(fail(saveError));
      setIsSaving(false);
    }
  };

  const restore = async () => {
    setIsSaving(true);
    await putBack(
      justPlanned.get(plannedKey)?.undo ?? (await moveCover([], [], {})),
    );
    setIsSaving(false);
  };

  const getFooterNote = () => {
    if (isSkipped) {
      return !isUndoLive && isMovedToCover(user?.uid ?? '', day.dayKey)
        ? MISSED_PAY_WORDS.movedStays
        : undefined;
    }
    return isChosen ? undefined : MISSED_PAY_WORDS.needsPick;
  };

  const getCovered = () =>
    covered.length > 0 && (
      <ActionSection caption={MISSED_PAY_WORDS.covered}>
        <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
          {covered.map((row) => (
            <li
              key={row.key}
              className='flex min-h-11 items-center gap-3 px-3 py-2 text-sm'
            >
              {row.isPartly ? (
                <CircleDashed
                  className='text-muted-foreground size-5 shrink-0'
                  aria-hidden='true'
                />
              ) : (
                <TickMark variant='soft' />
              )}
              <span className='min-w-0 flex-1'>
                <span className='block font-medium wrap-break-word'>
                  {row.name}
                </span>
                <span
                  className={join(
                    'block',
                    row.isLate
                      ? 'text-(--runway-warning-ink)'
                      : 'text-muted-foreground',
                  )}
                >
                  <MaskedText>{row.detail}</MaskedText>
                </span>
              </span>
            </li>
          ))}
        </ul>
      </ActionSection>
    );

  const getRowFace = (row: NeededRow, door?: string) => (
    <>
      <ItemBadge name={row.name} emoji={row.emoji} itemId={row.id} />
      <span className='min-w-0 flex-1'>
        <span className='block font-medium wrap-break-word'>{row.name}</span>
        <span className='text-muted-foreground block text-sm'>
          {row.detail}
        </span>
        {door && <span className='text-primary block text-sm'>{door}</span>}
      </span>
      <span className='shrink-0 font-medium tabular-nums'>
        <SensitiveValue>{formatCentsShort(row.cents)}</SensitiveValue>
      </span>
    </>
  );

  const getNeeded = () =>
    needed.length > 0 && (
      <ActionSection
        caption={
          isSkipped ? MISSED_PAY_WORDS.stillShort : MISSED_PAY_WORDS.needs
        }
      >
        <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
          {needed.map((row) =>
            isBillDoor(row.id) ? (
              <li key={row.id}>
                <Button
                  variant='base'
                  className='flex h-auto min-h-14 w-full flex-wrap items-center justify-start gap-x-3 gap-y-1 rounded-none px-3 py-2 text-left font-normal whitespace-normal'
                  onClick={() => openBill(row.id)}
                >
                  {getRowFace(row, COVER_FROM_WORDS.openBillSub)}
                  <ChevronRight
                    className='text-muted-foreground h-4 w-4 shrink-0'
                    aria-hidden='true'
                  />
                </Button>
              </li>
            ) : (
              <li
                key={row.id}
                className='flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2'
              >
                {getRowFace(row)}
                {isSkipped && (
                  <Button
                    variant='secondary'
                    size='sm'
                    className='min-h-10 shrink-0'
                    onClick={() => setShortFix(row)}
                  >
                    {MISSED_PAY_WORDS.coverRow}
                  </Button>
                )}
              </li>
            ),
          )}
        </ul>
      </ActionSection>
    );

  const openPayment = (itemId: string) => {
    onClose();
    afterBackLayersClose(() => void showOnPlan('bills', { itemId }));
  };
  const getOutOfReach = () =>
    outOfReach.length > 0 && (
      <ActionSection caption={MISSED_PAY_WORDS.stillShort}>
        <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
          {outOfReach.map((entry) => (
            <li key={`${entry.id}_${entry.dueOn}`}>
              <Button
                variant='base'
                className='flex h-auto min-h-14 w-full flex-wrap items-center justify-start gap-x-3 gap-y-1 rounded-none px-3 py-2 text-left font-normal whitespace-normal'
                onClick={() => openPayment(entry.id)}
              >
                {getRowFace(toBillRow(entry), MISSED_PAY_WORDS.openPayment)}
                <ChevronRight
                  className='text-muted-foreground h-4 w-4 shrink-0'
                  aria-hidden='true'
                />
              </Button>
            </li>
          ))}
        </ul>
      </ActionSection>
    );

  const getNextLine = () =>
    nextOn !== null &&
    (hasPausedWant || laterBills.length > 0) && (
      <p className='text-muted-foreground text-sm'>
        {MISSED_PAY_WORDS.next(
          hasPausedWant ? (untilText ?? '') : null,
          laterBills,
        )}
      </p>
    );

  const title = MISSED_PAY_WORDS[isSkipped ? 'skippedTitle' : 'title'](
    dayText,
    isOneTime,
  );

  return (
    <Subview
      overlay={isOverlay}
      title={title}
      onClose={requestClose}
      headerAction={<ValuesEyeButton />}
      className='[&_h1]:text-xl max-[359px]:[&_h1]:text-base'
    >
      {!isReady ? (
        <p className='text-muted-foreground text-sm'>Getting this day.</p>
      ) : (
        <div className='space-y-5 pb-5'>
          {!isSkipped && need > 0 && (
            <p>
              <span className='block text-4xl font-semibold tabular-nums'>
                <SensitiveValue>{formatCentsShort(need)}</SensitiveValue>
              </span>
              <span className='text-muted-foreground text-sm'>
                {MISSED_PAY_WORDS.needed(untilText)}
              </span>
            </p>
          )}
          <p className='text-muted-foreground text-sm'>
            {need === 0 &&
            outOfReach.length === 0 &&
            lookahead !== null &&
            !isAnythingLate(lookahead) &&
            (isSkipped || !covered.some((row) => row.isLate))
              ? MISSED_PAY_WORDS.allCovered(untilText, isSkipped)
              : MISSED_PAY_WORDS.lead(untilText, isSkipped)}
          </p>
          {getCovered()}
          {getNeeded()}
          {getOutOfReach()}
          {!isSkipped && need > 0 && (
            <CoverFromPlaces
              need={need}
              places={places}
              choice={choice}
              onChange={setChoice}
              onSet={() => setIsSetting(true)}
              disabled={isSaving}
              nothing={
                needed.some((row) => kinds.get(row.id) === 'bill')
                  ? { kind: needed.length === 1 ? 'bill' : 'bills' }
                  : undefined
              }
            />
          )}
          {!isSkipped && getNextLine()}
          {isSkipped && (
            <p className='text-muted-foreground flex items-center gap-2 text-sm'>
              <CalendarX className='size-4 shrink-0' aria-hidden='true' />
              {MISSED_PAY_WORDS.off(dayText, isOneTime)}
            </p>
          )}
          <DebugDetails
            title='Behind the scenes'
            message={`Skipped: ${isSkipped}. Need ${need} until ${until}.`}
            facts={[
              ...due.map(
                (entry) =>
                  `${names.get(entry.id)?.name}: due ${entry.dueOn}, short ${entry.shortCents}`,
              ),
              ...takes.map((take) => `From ${take.id}: ${take.cents}`),
            ]}
          />
        </div>
      )}
      {isReady && (
        <ModalFooterActions
          note={error ?? getFooterNote()}
          rightActions={
            isSkipped ? (
              <Button
                variant='secondary'
                disabled={isSaving}
                loading={isSaving}
                onClick={() => void restore()}
              >
                <Undo2 className='mr-1.5 h-4 w-4' aria-hidden='true' />
                {isUndoLive && planned?.hasMoved
                  ? MOVE_WORDS.undo
                  : CONFIRM_WORDS.undoNotArrived}
              </Button>
            ) : (
              <Button
                disabled={isSaving || !isChosen}
                loading={isSaving}
                onClick={() => void planAround()}
              >
                {MISSED_PAY_WORDS.plan}
              </Button>
            )
          }
        />
      )}
      {isSetting && (
        <CoverSetAmounts
          need={need}
          places={places}
          choice={choice}
          onChange={setChoice}
          onClose={() => setIsSetting(false)}
        />
      )}
      {shortFix && (
        <CoverFromSheet
          target={shortFix}
          onClose={() => setShortFix(null)}
          onLeave={() => {
            setShortFix(null);
            onClose();
          }}
          onOpenBill={
            openDayKey === null
              ? undefined
              : (itemId) => void showBillOverDay(itemId, 'moveDue')
          }
        />
      )}
    </Subview>
  );
}

export default NotArrivedView;
