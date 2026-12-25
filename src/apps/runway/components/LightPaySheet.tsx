import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { ChevronRight, Wallet } from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import FoldedSection from '@/components/FoldedSection';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import SensitiveValue, { MASK } from '@/components/SensitiveValue';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAuth } from '@/hooks/useAuth';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { store, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import PlanShareNote from '@apps/runway/components/PlanShareNote';
import { useFreeDraw } from '@apps/runway/hooks/useFreeDraw';
import { ActionSection } from '@apps/runway/components/ActionSection';
import ItemBadge from '@apps/runway/components/ItemBadge';
import { MaskedText } from '@apps/runway/components/MaskedText';
import SetAmountsView, {
  type SetAmountsPlace,
} from '@apps/runway/components/SetAmountsView';
import {
  CONFIRM_COVER_WORDS,
  CONFIRM_WORDS,
  DRAFT_WORDS,
  LIGHT_PAY_WORDS,
  SET_AMOUNTS_WORDS,
} from '@apps/runway/constants';
import { getFreeToSpendFigure } from '@apps/runway/engine/balances';
import {
  countUnresolvedHolds,
  getProtectedLineIds,
  toRecordLines,
} from '@apps/runway/engine/confirm';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  applyLineEdits,
  getLineTitle,
  sumLines,
} from '@apps/runway/engine/differences';
import { effectiveStance } from '@apps/runway/engine/stance';
import { useRecordedEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { confirmDay } from '@apps/runway/store/actions/dayActions';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectComingDays,
  selectConfirmedRecord,
  selectResolvedPlan,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import { selectComingDraft } from '@apps/runway/store/selectors/lookaheadSelectors';

import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import type { Cents, RecordLine } from '@apps/runway/types';
import { isOfflineFailure } from '@apps/runway/utils/offlineText';
import { previewLightPay } from '@apps/runway/utils/lightPayPreview';
import { getOneTimePayIds } from '@apps/runway/utils/payFrom';
import {
  createLedgerMemo,
  isPayAwayDrop,
  getPayPlanCents,
  selectIsPayAway,
} from '@apps/runway/utils/savedPreview';
import {
  getRoom,
  getTotal,
  takeForPicks,
  takeWantsThen,
  type Amounts,
  type PickPlace,
} from '@apps/runway/utils/setAmounts';

const FREE_PLACE = 'free';
const OTHERS_SHOWN = 4;
const readPreview = createLedgerMemo<ReturnType<typeof previewLightPay>>();
const readSetPreview = createLedgerMemo<ReturnType<typeof previewLightPay>>();

interface LightPaySheetProps {
  incomeDayKey: string;
  /** What came in. */
  receivedCents: Cents;
  /** The day it came in; today when left out. */
  arrivedOn?: number;
  note?: string | null;
  /** The pay is confirmed. */
  onDone: () => void;
  onClose: () => void;
}

interface LightPlace extends SetAmountsPlace, PickPlace {
  rank: number;
  line: RecordLine | null;
}

const getRank = (line: RecordLine, isProtected: boolean) => {
  if (isProtected) return 4;
  if (line.tier === 'want') return 0;
  return line.tier === 'should' ? 1 : 3;
};

/** A pay that came in short: one proposed way to make it fit, others to pick instead, and nothing written until the person says so. */
function LightPaySheet({
  incomeDayKey,
  receivedCents,
  arrivedOn,
  note = null,
  onDone,
  onClose,
}: LightPaySheetProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { isHidden } = useValuesHidden();
  const today = todayAsUtcDate();
  const freeDraw = useFreeDraw(today);
  const view = useAppSelector((state) =>
    selectComingDraft(state, incomeDayKey, today),
  );
  const isConfirmed = useAppSelector(
    (state) => selectConfirmedRecord(state, incomeDayKey) !== null,
  );
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const planStance = useAppSelector(selectStance);
  const isLink = useAppSelector((state) => selectLevel(state) === 'link');
  const balances = useAppSelector(selectBalances);
  const isPayAway = useAppSelector((state) =>
    selectIsPayAway(state, incomeDayKey),
  );
  const plan = useAppSelector((state) => selectResolvedPlan(state, today));
  const emojiOf = useRecordedEmojiResolver();
  const items = useAppSelector((state) => state.runway.items);
  // The preview below reads the whole ledger, so any of it changing draws the sheet again.
  const ledger = useAppSelector((state) => state.runway);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [split, setSplit] = useState<{ need: Cents; amounts: Amounts } | null>(
    null,
  );
  const [isSetting, setIsSetting] = useState(false);
  const [isAllShown, setIsAllShown] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestClose = useDiscardGuard({
    isDirty: picked !== null || split !== null,
    isBusy: isSaving,
    onClose,
  });

  // The day reads as confirmed while its write is on the way; a refused one comes back here with every pick kept.
  if (isSaving && (!view || isConfirmed)) return null;

  if (!view || isConfirmed) {
    return (
      <FormSheet isOpen onClose={onClose} title={LIGHT_PAY_WORDS.sheetTitle}>
        <p className='text-muted-foreground text-sm'>
          {isConfirmed ? LIGHT_PAY_WORDS.already : LIGHT_PAY_WORDS.gone}
        </p>
        <ModalFooterActions
          rightActions={<Button onClick={onClose}>Done</Button>}
        />
      </FormSheet>
    );
  }

  const { day, draft } = view;
  const stance = effectiveStance(planStance, day.stanceOverride);
  const lines = toRecordLines(draft, view.items);
  const nextDayOn = comingDays.find((coming) => coming.on > day.on)?.on ?? null;
  const protectedIds = getProtectedLineIds(draft, nextDayOn);
  const short = Math.max(0, draft.moneyCents - receivedCents);
  const need = Math.max(0, sumLines(lines) - receivedCents);
  // The person's own split stands only for the need it was set for.
  const custom = split?.need === need ? split.amounts : null;
  const setCustom = (next: Amounts | null) =>
    setSplit(next && { need, amounts: next });
  const figure = getFreeToSpendFigure(balances);
  const freeCents = figure.kind === 'amount' ? Math.max(0, figure.cents) : 0;
  const goalIds = new Set(
    items.flatMap((item) => (item.kind === 'goal' ? [item.id] : [])),
  );
  const billLineIds = new Set(
    draft.lines.flatMap((line) => (line.bill === null ? [] : [line.lineId])),
  );
  const dueNowIds = new Set(
    draft.lines.flatMap((line) =>
      line.bill !== null && line.bill.dueOn <= today ? [line.lineId] : [],
    ),
  );
  const linePlaces: LightPlace[] = lines
    .filter((line) => line.cents > 0 && !line.repaysFree)
    .map((line) => {
      const name = getLineTitle(line) || 'Bill';
      return {
        id: line.lineId,
        name,
        mark: (
          <ItemBadge
            name={name}
            emoji={emojiOf(line.emoji, line.itemId)}
            itemId={line.itemId}
          />
        ),
        hasCents: line.cents,
        floor: 0,
        suggestedCents: 0,
        isWant:
          line.tier === 'want' &&
          !billLineIds.has(line.lineId) &&
          !goalIds.has(line.itemId) &&
          !protectedIds.has(line.lineId),
        rank: getRank(line, protectedIds.has(line.lineId)),
        isEssential:
          billLineIds.has(line.lineId) ||
          getRank(line, protectedIds.has(line.lineId)) >= 3,
        line,
      };
    })
    .reverse();
  const freePlace: LightPlace = {
    id: FREE_PLACE,
    name: SET_AMOUNTS_WORDS.freeName,
    mark: (
      <span className='bg-accent border-border grid size-10 shrink-0 place-items-center rounded-xl border'>
        <Wallet className='size-5' aria-hidden='true' />
      </span>
    ),
    hasCents: freeCents,
    floor: 0,
    suggestedCents: 0,
    isWant: false,
    rank: 2,
    line: null,
  };
  const ordered = [...linePlaces, ...(freeCents > 0 ? [freePlace] : [])].sort(
    (a, b) => a.rank - b.rank,
  );
  const suggested = takeWantsThen(ordered, need, FREE_PLACE);
  const places = ordered.map((place) => ({
    ...place,
    suggestedCents: suggested[place.id] ?? 0,
  }));
  const getAmounts = (): Amounts => {
    if (custom) return custom;
    if (picked === null) return suggested;
    return takeForPicks(places, need, picked);
  };
  const asked = getAmounts();
  const previewWith = (read: typeof readPreview, split: Amounts) =>
    read(
      ledger,
      [day, stance, view.fingerprint, arrivedOn, receivedCents, note, split],
      () =>
        previewLightPay(store.getState(), {
          dayId: incomeDayKey,
          day,
          draft,
          names: view.items,
          stance,
          fingerprint: view.fingerprint,
          arrivedOn: arrivedOn ?? today,
          arrivedCents: receivedCents,
          note,
          freeId: FREE_PLACE,
          amounts: split,
        }),
    );
  const { amounts, moved, also, freeAfterCents } = previewWith(
    readPreview,
    asked,
  );
  const getFreeThen = (after: Cents) => Math.max(0, after);
  const getSetDetail = (placeId: string, split: Amounts) =>
    placeId === FREE_PLACE
      ? `${LIGHT_PAY_WORDS.then} ${formatCents(getFreeThen(previewWith(readSetPreview, split).freeAfterCents))}`
      : null;
  const pickedIds =
    picked ??
    places
      .filter((place) => (suggested[place.id] ?? 0) > 0)
      .map((place) => place.id);
  const covered = getTotal(places, amounts);
  const chosenIds = [
    ...pickedIds,
    ...places.flatMap((place) =>
      (amounts[place.id] ?? 0) > 0 && !pickedIds.includes(place.id)
        ? [place.id]
        : [],
    ),
  ];
  const chosen = places.filter((place) => chosenIds.includes(place.id));
  const others = places.filter((place) => !chosenIds.includes(place.id));
  const musts = others.filter((place) => place.line?.tier === 'must');
  const optional = others.filter((place) => !musts.includes(place));
  const shownOthers = isAllShown ? optional : optional.slice(0, OTHERS_SHOWN);
  const isEssentialTaken = places.some(
    (place) => place.line?.tier === 'must' && (amounts[place.id] ?? 0) > 0,
  );
  const isEssentialForced =
    places
      .filter((place) => place.line?.tier !== 'must')
      .reduce((sum, place) => sum + getRoom(place), 0) < need;
  const isOneTime = getOneTimePayIds(plan).has(day.payLineId);
  const hasHolds = countUnresolvedHolds(draft) > 0;
  const isCovered = covered === need;
  const toPlace = need - covered;
  const getEssentialText = () => {
    if (isEssentialForced) return LIGHT_PAY_WORDS.takesEssential;
    if (!isCovered) return null;
    return isEssentialTaken
      ? LIGHT_PAY_WORDS.usesEssential
      : LIGHT_PAY_WORDS.essentialsWhole;
  };
  const getLead = () => {
    const amount = formatCentsShort(need);
    // While something is left to place, the footer beside the button says how much.
    const placing = isCovered
      ? LIGHT_PAY_WORDS.placed(isHidden ? null : amount)
      : null;
    return [
      need < short
        ? LIGHT_PAY_WORDS.spareCovers(
            isHidden ? MASK : formatCentsShort(short - need),
          )
        : null,
      placing,
      getEssentialText(),
    ]
      .filter(Boolean)
      .join(' ');
  };
  const leftBefore = draft.freeToSpend.cents;
  const sumOf = (entries: readonly { cents: Cents }[]) =>
    isHidden
      ? null
      : formatCentsShort(entries.reduce((sum, entry) => sum + entry.cents, 0));
  const movedNames = moved.map(
    (entry) =>
      places.find((place) => place.id === entry.lineId)?.name ?? 'A bill',
  );
  // Only once the gap is closed: a partial pick has no save to measure.
  const rowsCents =
    (amounts[FREE_PLACE] ?? 0) +
    also.reduce((sum, entry) => sum + entry.cents, 0);
  const planCents =
    covered === need
      ? getPayPlanCents(isLink, freeCents, freeAfterCents, rowsCents)
      : 0;
  const isAway =
    covered === need &&
    isPayAwayDrop(isPayAway, freeCents, freeAfterCents, rowsCents);
  const lateDraws = freeDraw.shares.filter(
    (share) => share.isLate && !share.isSelfPaid,
  );
  const movedNotes = [
    moved.length === 0
      ? null
      : LIGHT_PAY_WORDS.freeGives(movedNames, sumOf(moved)),
    also.length === 0
      ? null
      : LIGHT_PAY_WORDS.freeAlso(
          also.map((entry) => entry.name),
          sumOf(also),
        ),
  ].flatMap((text) => (text === null ? [] : [text]));
  const lateNotes = [
    lateDraws.length === 0
      ? null
      : LIGHT_PAY_WORDS.freeNeeds(
          lateDraws.map((share) => share.name),
          sumOf(lateDraws),
        ),
  ].flatMap((text) => (text === null ? [] : [text]));

  const getNotes = (notes: readonly string[]) =>
    notes.map((text) => (
      <p key={text} className='text-muted-foreground text-sm'>
        <MaskedText>{text}</MaskedText>
      </p>
    ));

  const toggle = (id: string) => {
    setCustom(null);
    setPicked(
      chosenIds.includes(id)
        ? chosenIds.filter((entry) => entry !== id)
        : [...chosenIds, id],
    );
  };

  const handleUse = async () => {
    if (!user || !isCovered || hasHolds) return;
    const edits = Object.fromEntries(
      places.flatMap((place) => {
        const take = amounts[place.id] ?? 0;
        return place.line === null || take === 0
          ? []
          : [[place.id, place.line.cents - take] as const];
      }),
    );
    const adjusted = applyLineEdits(lines, edits, draft.days[0]?.dayKey ?? '');
    const coverCents = Math.max(0, sumLines(adjusted) - receivedCents);
    const now = getFreeToSpendFigure(selectBalances(store.getState()));
    if (
      coverCents > 0 &&
      coverCents > (now.kind === 'amount' ? now.cents : 0)
    ) {
      setPicked(null);
      setCustom(null);
      setError(CONFIRM_COVER_WORDS.coverGone);
      return;
    }
    if (!navigator.onLine) {
      setError(CONFIRM_WORDS.offline);
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      await confirmDay(user.uid, encryption, {
        day: {
          payLineId: day.payLineId,
          sourceId: day.sourceId,
          expectedOn: day.on,
        },
        draft,
        names: view.items,
        stance,
        fingerprint: view.fingerprint,
        overrideFingerprint: view.overrideFingerprint,
        arrivedOn: arrivedOn ?? today,
        arrivedCents: receivedCents,
        note,
        edits,
        lineNotes: {},
        coverCents,
      });
      onDone();
    } catch (confirmError) {
      const message = isOfflineFailure(confirmError)
        ? CONFIRM_WORDS.offline
        : getErrorMessage(confirmError, LIGHT_PAY_WORDS.failed);
      setError(message);
      setIsSaving(false);
      addToast({
        title: LIGHT_PAY_WORDS.failed,
        description: message,
        type: 'error',
      });
    }
  };

  // Free to Spend's row: what it gives the gap, then where the save leaves it.
  const freeAfterShown = getFreeThen(freeAfterCents);
  const getPickedDetail = (place: LightPlace) =>
    place.id === FREE_PLACE ? (
      <>
        {LIGHT_PAY_WORDS.then}{' '}
        <SensitiveValue>{formatCents(freeAfterShown)}</SensitiveValue>
      </>
    ) : (
      <SensitiveValue>
        {LIGHT_PAY_WORDS.wasNow(
          formatCentsShort(place.hasCents),
          formatCentsShort(place.hasCents - (amounts[place.id] ?? 0)),
        )}
      </SensitiveValue>
    );

  const getRow = (place: LightPlace, isPicked: boolean) => {
    const take = isPicked ? (amounts[place.id] ?? 0) : 0;
    const isFree = place.id === FREE_PLACE;
    const chip = isPicked && take > 0 && (
      <span className='shrink-0 font-medium tabular-nums'>
        <SensitiveValue>{`−${isFree ? formatCents(take) : formatCentsShort(take)}`}</SensitiveValue>
      </span>
    );
    return (
      <li key={place.id}>
        <Button
          variant='base'
          aria-pressed={isPicked}
          aria-label={place.name}
          disabled={isSaving}
          onClick={() => toggle(place.id)}
          className='flex h-auto min-h-14 w-full items-center gap-3 rounded-none px-3 py-1.5 text-left max-[359px]:gap-2'
        >
          <AppCheckbox
            isDisplayOnly
            checked={isPicked}
            className='opacity-100'
          />
          {place.mark}
          <span className='min-w-0 flex-1'>
            {/* Beside the name, not the whole row, so Free to Spend's two lines fit at 320px. */}
            <span className='flex items-center justify-between gap-2'>
              <span className='min-w-0 font-medium wrap-break-word'>
                {place.name}
              </span>
              {isFree && chip}
            </span>
            <span className='text-muted-foreground block text-sm font-normal'>
              {isPicked ? (
                getPickedDetail(place)
              ) : (
                <SensitiveValue>
                  {place.line === null
                    ? LIGHT_PAY_WORDS.has(formatCentsShort(place.hasCents))
                    : LIGHT_PAY_WORDS.hasThisPay(
                        formatCentsShort(place.hasCents),
                      )}
                </SensitiveValue>
              )}
            </span>
            {dueNowIds.has(place.id) && (
              <span className='text-warning block text-sm font-normal'>
                {LIGHT_PAY_WORDS.dueNow}
              </span>
            )}
          </span>
          {!isFree && chip}
        </Button>
      </li>
    );
  };

  const getRows = (rows: LightPlace[], isPicked: boolean) => (
    <ul className='border-border divide-border divide-y overflow-hidden rounded-2xl border bg-(--color-card)'>
      {rows.map((place) => getRow(place, isPicked))}
    </ul>
  );

  const getNote = () => {
    if (error) return error;
    if (hasHolds) return CONFIRM_WORDS.holds;
    return isCovered ? undefined : (
      <MaskedText>
        {SET_AMOUNTS_WORDS.toGo(formatCentsShort(toPlace))}
      </MaskedText>
    );
  };

  const getChoices = () => {
    if (need === 0) {
      return (
        <div className='space-y-2'>
          <p className='text-muted-foreground text-sm'>
            {LIGHT_PAY_WORDS.spare}
          </p>
          <div className='border-border flex min-h-14 flex-wrap items-center justify-between gap-x-3 rounded-2xl border bg-(--color-card) px-3 py-2'>
            <span className='font-medium'>{DRAFT_WORDS.dayLeft}</span>
            <span className='font-semibold tabular-nums'>
              <SensitiveValue>
                {LIGHT_PAY_WORDS.wasNow(
                  formatCentsShort(leftBefore),
                  formatCentsShort(leftBefore - short),
                )}
              </SensitiveValue>
            </span>
          </div>
        </div>
      );
    }
    if (custom) {
      return (
        <ActionSection caption={SET_AMOUNTS_WORDS.yours}>
          <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
            {places
              .filter((place) => (amounts[place.id] ?? 0) > 0)
              .map((place) => (
                <li
                  key={place.id}
                  className='flex min-h-14 items-center gap-3 px-3 py-2'
                >
                  {place.mark}
                  <span className='min-w-0 flex-1 font-medium wrap-break-word'>
                    {place.name}
                  </span>
                  <span className='shrink-0 font-medium tabular-nums'>
                    <SensitiveValue>
                      {`−${formatCentsShort(amounts[place.id] ?? 0)}`}
                    </SensitiveValue>
                  </span>
                </li>
              ))}
          </ul>
        </ActionSection>
      );
    }
    return (
      <>
        {chosen.length > 0 && (
          <ActionSection
            caption={
              picked === null
                ? LIGHT_PAY_WORDS.suggested
                : LIGHT_PAY_WORDS.picked
            }
          >
            {getRows(chosen, true)}
          </ActionSection>
        )}
        {optional.length > 0 && (
          <ActionSection
            caption={
              chosen.length > 0
                ? LIGHT_PAY_WORDS.others
                : LIGHT_PAY_WORDS.pickFrom
            }
          >
            {getRows(shownOthers, false)}
            {optional.length > shownOthers.length && (
              <Button
                variant='tertiary'
                size='sm'
                className='min-h-10 w-full'
                onClick={() => setIsAllShown(true)}
              >
                {LIGHT_PAY_WORDS.showAll(optional.length)}
              </Button>
            )}
          </ActionSection>
        )}
        {musts.length > 0 && (
          <FoldedSection label={LIGHT_PAY_WORDS.musts} count={musts.length}>
            {getRows(musts, false)}
          </FoldedSection>
        )}
      </>
    );
  };

  return (
    <>
      <FormSheet
        isOpen={!isSetting}
        onClose={requestClose}
        title={LIGHT_PAY_WORDS.heading(
          isHidden ? null : formatCentsShort(short),
          isOneTime,
        )}
        actions={<ValuesEyeButton />}
      >
        <div className='space-y-4'>
          {need > 0 && getLead() !== '' && (
            <p className='text-sm'>
              <MaskedText>{getLead()}</MaskedText>
            </p>
          )}
          {getChoices()}
          {getNotes(movedNotes)}
          <PlanShareNote
            planCents={planCents}
            isOneTime={isOneTime}
            isUnmatched={isAway}
          />
          {getNotes(lateNotes)}
          {need > 0 && isCovered && (
            <p role='status' className='text-success text-center font-medium'>
              <MaskedText>
                {SET_AMOUNTS_WORDS.covered(
                  formatCentsShort(covered),
                  formatCentsShort(need),
                )}
              </MaskedText>
            </p>
          )}
          {need > 0 && (
            <>
              <Button
                variant='tertiary'
                className='min-h-10 w-full gap-1'
                disabled={isSaving}
                onClick={() => setIsSetting(true)}
              >
                {custom ? SET_AMOUNTS_WORDS.change : SET_AMOUNTS_WORDS.door}
                <ChevronRight className='size-4' aria-hidden='true' />
              </Button>
            </>
          )}
        </div>
        <ModalFooterActions
          note={getNote()}
          rightActions={
            <Button
              disabled={isSaving || !isCovered || hasHolds}
              loading={isSaving}
              onClick={() => void handleUse()}
            >
              {LIGHT_PAY_WORDS.use}
            </Button>
          }
        />
      </FormSheet>
      {isSetting && (
        <SetAmountsView
          need={need}
          places={places}
          initial={amounts}
          getDetail={getSetDetail}
          onClose={() => setIsSetting(false)}
          onUse={(next) => {
            const isSuggested = places.every(
              (place) => (next[place.id] ?? 0) === place.suggestedCents,
            );
            const isSame = places.every(
              (place) => (next[place.id] ?? 0) === (amounts[place.id] ?? 0),
            );
            if (isSuggested || !isSame) {
              setPicked(null);
              setCustom(isSuggested ? null : next);
            }
            setIsSetting(false);
          }}
        />
      )}
    </>
  );
}

export default LightPaySheet;
