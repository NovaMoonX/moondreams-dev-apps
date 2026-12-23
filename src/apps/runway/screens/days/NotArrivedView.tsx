import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { CalendarX, Undo2 } from 'lucide-react';

import ModalFooterActions from '@/components/ModalFooterActions';
import SensitiveValue from '@/components/SensitiveValue';
import Subview from '@/components/Subview';
import TickMark from '@/components/TickMark';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import DebugDetails from '@/components/DebugDetails';
import { useAuth } from '@/hooks/useAuth';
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
import {
  CONFIRM_WORDS,
  MISSED_PAY_WORDS,
  MOVE_WORDS,
} from '@apps/runway/constants';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { addUtcDays, todayAsUtcDate } from '@apps/runway/engine/dates';
import type { ListedDay } from '@apps/runway/engine/depositDays';
import {
  useCoverMoves,
  useCoverPlaces,
  type CoverTarget,
} from '@apps/runway/hooks/useCoverMoves';
import { useRecordedEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  markNotArrived,
  undoNotArrived,
} from '@apps/runway/store/actions/dayActions';
import {
  selectBillPayments,
  selectBills,
  selectComingDays,
  selectDraft,
  selectIsMovesLoaded,
  selectIsRecordsReady,
  selectResolvedPlan,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  getCoverState,
  getTakes,
  NO_COVER_CHOICE,
  type CoverChoice,
} from '@apps/runway/utils/coverChoice';
import { listBillsDue, NO_NEXT_PAY_DAYS } from '@apps/runway/utils/missedPay';
import { isOfflineFailure } from '@apps/runway/utils/offlineText';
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
  text: string;
}

/** A pay that is not coming: what is already covered, what still needs money before the next one, where that comes from, and then the day comes off the plan. */
function NotArrivedView({
  day,
  onClose,
  onBack = onClose,
  isOverlay = false,
}: NotArrivedViewProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const today = todayAsUtcDate();
  const mask = useMaskedText();
  const isSkipped = day.status === 'notArrived';
  const view = useAppSelector((state) => selectDraft(state, day.dayKey, today));
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const payments = useAppSelector((state) => selectBillPayments(state, today));
  const bills = useAppSelector((state) => selectBills(state, today));
  const items = useAppSelector((state) => state.runway.items);
  const plan = useAppSelector((state) => selectResolvedPlan(state, today));
  const isReady = useAppSelector(
    (state) => selectIsRecordsReady(state) && selectIsMovesLoaded(state),
  );
  const emojiOf = useRecordedEmojiResolver();
  const cover = useCoverMoves();
  const [choice, setChoice] = useState<CoverChoice>(NO_COVER_CHOICE);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [frozen, setFrozen] = useState<{
    needed: NeededRow[];
    covered: CoveredRow[];
  } | null>(null);
  const [shortFix, setShortFix] = useState<CoverTarget | null>(null);
  const [isSetting, setIsSetting] = useState(false);

  const next = comingDays.find(
    (coming) => coming.on > day.on && coming.dayKey !== day.dayKey,
  );
  const nextOn = next?.on ?? null;
  const until = nextOn ?? addUtcDays(day.on, NO_NEXT_PAY_DAYS);
  const from = Math.min(day.on, today);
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
  const due = listBillsDue(payments, from, until).filter(({ id }) =>
    names.has(id),
  );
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
  const billNeeds = due
    .filter(({ shortCents }) => shortCents > 0)
    .map(({ id, dueOn, shortCents }) => ({
      id,
      name: names.get(id)?.name ?? '',
      emoji: emojiOf(names.get(id)?.emoji ?? null, id),
      cents: shortCents,
      detail: MISSED_PAY_WORDS.due(formatDateOrdinalUTC(dueOn)),
    }));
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
  const covered: CoveredRow[] =
    frozen?.covered ??
    due
      .filter(({ shortCents }) => shortCents === 0)
      .map(({ id, dueOn, isPaid }) => ({
        key: `${id}_${dueOn}`,
        text: MISSED_PAY_WORDS.coveredBill(
          names.get(id)?.name ?? '',
          formatDateOrdinalUTC(dueOn),
          isPaid,
        ),
      }));
  const laterBills = [
    ...new Set(
      lines.flatMap((line) =>
        line.bill !== null && line.bill.dueOn >= until && line.tier === 'must'
          ? [names.get(line.itemId)?.name ?? '']
          : [],
      ),
    ),
  ].filter(Boolean);
  const need = needed.reduce((sum, row) => sum + row.cents, 0);
  const places = useCoverPlaces(
    today,
    needed.map((row) => row.id),
  );
  const { amounts, isReady: isChosen } = getCoverState(places, need, choice);
  const takes = choice.isOther || need === 0 ? [] : getTakes(places, amounts);
  const untilText = nextOn === null ? null : formatDateOrdinalUTC(nextOn);
  const dayText = formatDateOrdinalUTC(day.on);
  const requestClose = useDiscardGuard({
    isDirty:
      !isSkipped &&
      (choice.picked.length > 0 || choice.custom !== null || choice.isOther),
    onClose: onBack,
    isBusy: isSaving,
  });
  const ref = {
    payLineId: day.payLineId,
    sourceId: day.sourceId,
    expectedOn: day.on,
  };

  const fail = (failure: unknown) =>
    isOfflineFailure(failure)
      ? CONFIRM_WORDS.offline
      : getErrorMessage(failure, MOVE_WORDS.failed);

  const putBack = async (undoMoves: () => Promise<unknown>) => {
    if (!user) return;
    try {
      await undoNotArrived(user.uid, await getRunwayEncryption(user.uid), ref);
      await undoMoves();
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
      const undoMoves = await cover(
        takes,
        needed,
        Object.fromEntries(places.map((place) => [place.id, place.name])),
      );
      try {
        await markNotArrived(
          user.uid,
          await getRunwayEncryption(user.uid),
          ref,
        );
      } catch (markError) {
        await undoMoves();
        throw markError;
      }
      addToast({
        title: MISSED_PAY_WORDS.done,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: MOVE_WORDS.undo,
          onClick: () => void putBack(undoMoves),
        },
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
    await putBack(async () => {});
    setIsSaving(false);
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
              <TickMark variant='soft' />
              <span className='min-w-0 flex-1 wrap-break-word'>{row.text}</span>
            </li>
          ))}
        </ul>
      </ActionSection>
    );

  const getNeeded = () =>
    needed.length > 0 && (
      <ActionSection
        caption={
          isSkipped
            ? MISSED_PAY_WORDS.stillShort
            : mask(MISSED_PAY_WORDS.needs(formatCentsShort(need), untilText))
        }
      >
        <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
          {needed.map((row) => (
            <li
              key={row.id}
              className='flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2'
            >
              <ItemBadge name={row.name} emoji={row.emoji} itemId={row.id} />
              <span className='min-w-0 flex-1'>
                <span className='block font-medium wrap-break-word'>
                  {row.name}
                </span>
                <span className='text-muted-foreground block text-sm'>
                  {row.detail}
                </span>
              </span>
              <span className='shrink-0 font-medium tabular-nums'>
                <SensitiveValue>{formatCentsShort(row.cents)}</SensitiveValue>
              </span>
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
          ))}
        </ul>
      </ActionSection>
    );

  const getNextLine = () =>
    nextOn !== null && (
      <p className='text-muted-foreground text-sm'>
        {MISSED_PAY_WORDS.next(untilText ?? '', laterBills)}
      </p>
    );

  const title = isSkipped
    ? MISSED_PAY_WORDS.skippedTitle(isOneTime)
    : MISSED_PAY_WORDS.title(isOneTime);

  return (
    <Subview overlay={isOverlay} title={title} onClose={requestClose}>
      {!isReady ? (
        <p className='text-muted-foreground text-sm'>Getting this day.</p>
      ) : (
        <div className='space-y-5 pb-5'>
          <div className='flex items-start justify-between gap-3'>
            <h3 className='text-2xl font-semibold wrap-break-word'>
              {need === 0
                ? MISSED_PAY_WORDS.allCovered(untilText)
                : MISSED_PAY_WORDS.lead(untilText, isSkipped)}
            </h3>
            <ValuesEyeButton />
          </div>
          {getCovered()}
          {getNeeded()}
          {!isSkipped && need > 0 && (
            <CoverFromPlaces
              need={need}
              places={places}
              choice={choice}
              onChange={setChoice}
              onSet={() => setIsSetting(true)}
              disabled={isSaving}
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
          note={
            error ??
            (isSkipped || isChosen ? undefined : MISSED_PAY_WORDS.needsPick)
          }
          rightActions={
            isSkipped ? (
              <Button
                variant='secondary'
                disabled={isSaving}
                loading={isSaving}
                onClick={() => void restore()}
              >
                <Undo2 className='mr-1.5 h-4 w-4' aria-hidden='true' />
                {CONFIRM_WORDS.undoNotArrived}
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
        <CoverFromSheet target={shortFix} onClose={() => setShortFix(null)} />
      )}
    </Subview>
  );
}

export default NotArrivedView;
