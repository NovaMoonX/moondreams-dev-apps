import { useEffect, useId, useRef, useState } from 'react';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import AmountHero from '@/components/AmountHero';
import PlanShareNote from '@apps/runway/components/PlanShareNote';
import { ActionSection } from '@apps/runway/components/ActionSection';
import BackLink from '@/components/BackLink';
import BeforeAfterRow from '@/components/BeforeAfterRow';
import InlineNotice from '@/components/InlineNotice';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import RevealChip from '@/components/RevealChip';
import SearchInput from '@/components/SearchInput';
import { useAuth } from '@/hooks/useAuth';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import SensitiveValue, { MASK } from '@/components/SensitiveValue';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { store, useAppSelector } from '@/store';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { selectDayMoveState } from '@apps/runway/store/selectors/moveSelectors';
import { useRecordedEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  centsToInputValue,
  formatCents,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import ItemBadge from '@apps/runway/components/ItemBadge';
import {
  LineAmountList,
  LineAmountView,
} from '@apps/runway/components/LineAmounts';
import {
  BlockerDoor,
  CoverCard,
  CutsSection,
} from '@apps/runway/components/ShortfallJourney';
import { MaskedText } from '@apps/runway/components/MaskedText';
import PayHoursField from '@apps/runway/components/PayHoursField';
import { getFreeToSpendFigure } from '@apps/runway/engine/balances';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  CONFIRM_COVER_WORDS,
  CONFIRM_FLOW_WORDS,
  CONFIRM_WORDS,
  CORRECT_COVER_WORDS,
  CORRECT_HIDDEN_WORDS,
  CORRECT_WORDS,
  DRAFT_WORDS,
  MAX_NOTE_LENGTH,
  RUNWAY_SEARCH_THRESHOLD,
} from '@apps/runway/constants';
import {
  buildCorrection,
  getCorrectionGap,
  getCorrectionId,
  getDayCover,
  type EffectiveSplit,
} from '@apps/runway/engine/correct';
import {
  getCoverable,
  getRemainder,
  suggestShortfall,
} from '@apps/runway/engine/differences';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  correctDay,
  DayChangedElsewhere,
} from '@apps/runway/store/actions/dayActions';
import {
  selectHeldByItem,
  selectLinkedDeposit,
  selectOpenDay,
  selectProposedRecord,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getGiveBack, readLacks } from '@apps/runway/utils/giveBack';
import {
  createLedgerMemo,
  describeHeld,
  previewCorrection,
  previewCorrectionCover,
  isPayAwayDrop,
  selectIsPayAway,
} from '@apps/runway/utils/savedPreview';
import { selectPayLineOn, toPayHours } from '@apps/runway/utils/payHours';
import type { Cents, CorrectionChange, DateOnly } from '@apps/runway/types';
import type { DayTickLists } from '@apps/runway/engine/moveDone';

const readPreview = createLedgerMemo<ReturnType<typeof previewCorrection>>();
const readWholeCover =
  createLedgerMemo<ReturnType<typeof previewCorrectionCover>>();
const readCutCover =
  createLedgerMemo<ReturnType<typeof previewCorrectionCover>>();
const readLackMemo = createLedgerMemo<ReturnType<typeof readLacks>>();

const readBaseLacks = (
  ledger: object,
  base: EffectiveSplit,
  dayOn: DateOnly | null,
) => {
  const today = todayAsUtcDate();
  return readLackMemo(ledger, [base.recordId, dayOn, today], () =>
    readLacks(
      store.getState(),
      today,
      { dayId: base.dayId, on: dayOn ?? today },
      base.lines,
    ),
  );
};

interface CorrectSheetProps {
  dayKey: string;
  base: EffectiveSplit;
  onClose: () => void;
}

type Blocker = { text: string; door: 'cover' | 'cuts' | null };

const isOfflineFailure = (error: unknown) =>
  !navigator.onLine ||
  /offline|unavailable/i.test(error instanceof Error ? error.message : '');

/** Corrects a confirmed day in two steps: the amounts, then what the change does to the envelopes, goals and bills before it is written. A correction that leaves the day short beyond its cover offers the same cover and cuts as Confirm; nothing moves without a tap. Needs a connection. */
function CorrectSheet({ dayKey, base, onClose }: CorrectSheetProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const isMounted = useRef(true);
  const coverId = useId();
  const cutsId = useId();
  const { isHidden } = useValuesHidden();
  const balances = useAppSelector(selectBalances);
  // The preview and the give-back read the whole ledger, so any of it changing draws the sheet again.
  const ledger = useAppSelector((state) => state.runway);
  const dayOn = useAppSelector(
    (state) => selectOpenDay(state, dayKey)?.expectedOn ?? null,
  );
  const payLine = useAppSelector((state) => {
    const day = selectOpenDay(state, dayKey);
    return day === null
      ? null
      : selectPayLineOn(state, day.payLineId, day.expectedOn);
  });
  const isFromBank = useAppSelector(
    (state) => selectLinkedDeposit(state, dayKey) !== null,
  );
  const emojiOf = useRecordedEmojiResolver();
  const items = useAppSelector((state) => state.runway.items);
  const held = useAppSelector(selectHeldByItem);
  const proposed = useAppSelector((state) =>
    selectProposedRecord(state, dayKey),
  );
  const moves = useAppSelector((state) => state.runway.moves);
  const [step, setStep] = useState<'edit' | 'review'>('edit');
  const [isKeptFree, setIsKeptFree] = useState(false);
  const [amount, setAmount] = useState(centsToInputValue(base.arrivedCents));
  const [isAmountOpen, setIsAmountOpen] = useState(false);
  const [hours, setHours] = useState('');
  const [lineInputs, setLineInputs] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const editingLine =
    base.lines.find((line) => line.lineId === editingLineId) ?? null;
  const [coverChoice, setCoverChoice] = useState<Cents>(0);
  const [undoInputs, setUndoInputs] = useState<Record<string, string> | null>(
    null,
  );
  const [note, setNote] = useState('');
  const [isNoting, setIsNoting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const arrivedCents = parseMoneyToCents(amount);
  const isPayAway = useAppSelector((state) => selectIsPayAway(state, dayKey));
  const parsed = Object.entries(lineInputs).map(
    ([lineId, text]) => [lineId, parseMoneyToCents(text)] as const,
  );
  const hasBadLine = parsed.some(([, cents]) => cents === null);
  const edits = Object.fromEntries(
    parsed.flatMap(([lineId, cents]) =>
      cents === null ? [] : [[lineId, cents] as const],
    ),
  ) as Record<string, Cents>;
  const kindOf = (itemId: string) =>
    items.find((item) => item.id === itemId)?.kind ?? null;
  const corrected =
    arrivedCents === null
      ? null
      : buildCorrection({
          base,
          arrivedCents,
          edits,
          note: null,
        });
  const back =
    arrivedCents === null || proposed === null
      ? {}
      : getGiveBack({
          base,
          proposed,
          arrivedCents,
          edits,
          items,
          moves,
          today: todayAsUtcDate(),
          lacks: readBaseLacks(ledger, base, dayOn),
        });
  const savedEdits = isKeptFree ? edits : { ...back, ...edits };
  const saving =
    arrivedCents === null
      ? null
      : buildCorrection({
          base,
          arrivedCents,
          edits: savedEdits,
          note: null,
        });
  const remainder =
    arrivedCents === null || corrected === null
      ? 0
      : getRemainder(arrivedCents, corrected.lines);
  const changes = corrected?.changes ?? [];
  const isChanged =
    corrected !== null &&
    (changes.length > 0 || corrected.arrivedCents !== base.arrivedCents);

  const hasAmount = arrivedCents !== null && arrivedCents > 0;
  const heldCover = getDayCover(base);
  const gap = hasAmount ? getCorrectionGap(base, remainder) : 0;
  const figure = getFreeToSpendFigure(balances);
  const freeCents = figure.kind === 'amount' ? figure.cents : null;
  const whole =
    gap > 0 && saving !== null && !hasBadLine
      ? readWholeCover(ledger, [base.recordId, saving, gap], () =>
          previewCorrectionCover(store.getState(), base, saving, gap),
        )
      : null;
  const room = whole?.roomCents ?? 0;
  const coverable = getCoverable(gap, room);
  const isCoverGone =
    whole !== null && Math.min(coverChoice, gap) > Math.max(0, room);
  const freeNowCents = balances.freeToSpendCents;
  // At Track and Plan the day takes back what it left before anything can be covered.
  const isGivingBack =
    base.freeToSpendCents > 0 && whole?.freeAfterCents !== freeNowCents;
  const cover = isCoverGone ? 0 : Math.min(coverChoice, gap);
  const rest = gap - cover;
  const isOfferingCover = rest > 0 && coverable > cover;
  // Hidden, every gap asks the same way: what Free to Spend can do would give its sign away.
  const isCoverAsked = isHidden ? rest > 0 : isOfferingCover;
  const correctedLines = corrected?.lines ?? base.lines;
  const billLineIds = new Set(
    base.lines
      .filter((line) => kindOf(line.itemId) === 'bill')
      .map((line) => line.lineId),
  );
  const suggestion =
    rest > 0 ? suggestShortfall(correctedLines, rest, billLineIds) : {};
  const suggested = Object.entries(suggestion).map(([lineId, cents]) => {
    const line = correctedLines.find((entry) => entry.lineId === lineId);
    return {
      lineId,
      itemId: line?.itemId ?? null,
      name:
        line === undefined || line.name === ''
          ? DRAFT_WORDS.billFallback
          : line.name,
      emoji: line === undefined ? null : emojiOf(line.emoji, line.itemId),
      fromCents: line?.cents ?? 0,
      toCents: cents,
    };
  });
  const loweredCount = correctedLines.filter((line) => {
    const was = base.lines.find((entry) => entry.lineId === line.lineId);
    return was !== undefined && line.cents < was.cents;
  }).length;

  const getBlocker = (): Blocker | null => {
    if (!hasAmount)
      return {
        text:
          arrivedCents === 0
            ? CORRECT_WORDS.neverCame
            : CONFIRM_WORDS.needsAmount,
        door: null,
      };
    if (hasBadLine) return { text: CONFIRM_WORDS.needsLineAmount, door: null };
    if (isCoverAsked)
      return { text: CONFIRM_COVER_WORDS.needsCover, door: 'cover' };
    if (rest > 0) return { text: CORRECT_COVER_WORDS.needsCuts, door: 'cuts' };
    if (!isChanged) return { text: CORRECT_WORDS.nothingChanged, door: null };
    return null;
  };
  const blocker = getBlocker();
  // With part covered, the figure is the save once the rest comes off the items.
  const cut =
    cover > 0 && rest > 0 && arrivedCents !== null
      ? buildCorrection({
          base,
          arrivedCents,
          edits: { ...savedEdits, ...suggestion },
          note: null,
        })
      : null;
  const covering =
    cut === null
      ? whole
      : readCutCover(ledger, [base.recordId, cut, gap], () =>
          previewCorrectionCover(store.getState(), base, cut, gap),
        );
  const saved =
    step === 'review' && saving !== null && blocker === null
      ? readPreview(ledger, [base.recordId, saving], () =>
          previewCorrection(store.getState(), base, saving),
        )
      : null;
  const isPayNoted =
    saved !== null &&
    freeCents !== null &&
    isPayAwayDrop(
      isPayAway,
      freeCents,
      saved.freeAfterCents,
      Math.max(0, -(saving?.freeToSpendCents ?? 0)),
    );
  const isFreeRowShown =
    saved !== null && freeCents !== null && saved.freeAfterCents !== freeCents;
  // A lowered bill says on its own row what Free to Spend takes over, so the two never read as cancelling.
  const lowered = new Set(
    (saving?.changes ?? [])
      .filter((change) => change.afterCents < change.beforeCents)
      .map((change) => change.itemId),
  );
  const heldById = new Map(
    (saved?.held ?? []).map((entry) => [entry.billId, entry.cents]),
  );
  // What a bill is held for is shared over its lowered lines, so it is never said twice.
  const takenOver = (saving?.changes ?? []).reduce<{
    left: Record<string, Cents>;
    byLine: Record<string, Cents>;
  }>(
    (acc, change) => {
      const left = acc.left[change.itemId] ?? heldById.get(change.itemId) ?? 0;
      const cents = Math.min(
        left,
        Math.max(0, change.beforeCents - change.afterCents),
      );
      return {
        left: { ...acc.left, [change.itemId]: left - cents },
        byLine: { ...acc.byLine, [change.lineId]: cents },
      };
    },
    { left: {}, byLine: {} },
  ).byLine;
  const heldNotes = describeHeld(
    (saved?.held ?? []).filter((entry) => !lowered.has(entry.billId)),
    new Set(),
    isHidden,
  );

  const applyCuts = () => {
    setUndoInputs(lineInputs);
    setLineInputs((current) => ({
      ...current,
      ...Object.fromEntries(
        Object.entries(suggestion).map(([lineId, cents]) => [
          lineId,
          centsToInputValue(cents),
        ]),
      ),
    }));
  };

  const undoCuts = () => {
    setLineInputs(undoInputs ?? {});
    setUndoInputs(null);
  };

  const changeAmount = (text: string) => {
    setAmount(text);
    setCoverChoice(0);
    setUndoInputs(null);
  };

  const goToFix = (door: Blocker['door']) => {
    const target = document.getElementById(door === 'cover' ? coverId : cutsId);
    target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target?.focus({ preventScroll: true });
  };

  const getFooterNote = (isDoor: boolean) => {
    if (blocker === null) return null;
    if (blocker.door === null) return blocker.text;
    return (
      <BlockerDoor
        text={blocker.text}
        isDoor={isDoor}
        onOpen={() => goToFix(blocker.door)}
      />
    );
  };

  const searchText = search.trim().toLowerCase();
  const visibleLines = base.lines.filter(
    (line) =>
      searchText === '' ||
      Object.hasOwn(edits, line.lineId) ||
      (line.name === '' ? DRAFT_WORDS.billFallback : line.name)
        .toLowerCase()
        .includes(searchText),
  );

  const getEffectText = (change: CorrectionChange) => {
    const delta = change.afterCents - change.beforeCents;
    const kind = kindOf(change.itemId);
    if (kind === 'goal') {
      const now = held[change.itemId] ?? 0;
      return `Saved so far ${formatCents(now)} to ${formatCents(now + delta)}.`;
    }
    if (kind === 'bill') {
      const heldCents = takenOver[change.lineId] ?? 0;
      if (delta < 0 && heldCents > 0) {
        return CORRECT_COVER_WORDS.lessHeld(
          formatCents(-delta),
          heldCents < -delta ? formatCents(heldCents) : null,
        );
      }
      return delta > 0
        ? `${formatCents(delta)} more set aside for this bill.`
        : `${formatCents(-delta)} less set aside for this bill.`;
    }
    return null;
  };

  const requestClose = useDiscardGuard({
    isDirty:
      amount !== centsToInputValue(base.arrivedCents) ||
      Object.keys(lineInputs).length > 0 ||
      note.trim() !== '' ||
      coverChoice > 0,
    onClose,
    isBusy: isSaving,
  });

  const { done: ticked } = useAppSelector((state) =>
    selectDayMoveState(state, todayAsUtcDate(), dayKey),
  );
  const hasUntick = (saving?.changes ?? []).some((change) =>
    ticked.has(change.lineId),
  );

  const offerUndo = (
    uid: string,
    written: EffectiveSplit,
    removed: DayTickLists,
  ) =>
    addToast({
      title: CORRECT_WORDS.saved,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: CORRECT_WORDS.undo,
        onClick: () =>
          void getRunwayEncryption(uid)
            .then((encryption) =>
              correctDay(uid, encryption, {
                dayId: dayKey,
                base: written,
                arrivedCents: base.arrivedCents,
                edits: Object.fromEntries(
                  base.lines.map((line) => [line.lineId, line.cents]),
                ),
                note: null,
                addedCoverCents: getDayCover(base),
                restoreTicks: removed,
              }),
            )
            .catch((undoError: unknown) => {
              addToast({
                title: CORRECT_WORDS.undoFailed,
                description: isOfflineFailure(undoError)
                  ? CORRECT_WORDS.offline
                  : getErrorMessage(undoError, 'Nothing was changed.'),
                type: 'error',
              });
            }),
      },
    });

  const handleSave = async () => {
    if (!user || blocker !== null || arrivedCents === null) return;
    const isCoverShort =
      cover > 0 &&
      saving !== null &&
      cover >
        previewCorrectionCover(store.getState(), base, saving, gap).roomCents;
    if (isCoverShort) {
      setCoverChoice(0);
      setError(CORRECT_COVER_WORDS.coverGone);
      setStep('edit');
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const removed = await correctDay(user.uid, encryption, {
        dayId: dayKey,
        base,
        arrivedCents,
        edits: savedEdits,
        note: note.trim() === '' ? null : note.trim(),
        addedCoverCents: cover,
      });
      if (saving && Object.keys(back).length > 0) {
        offerUndo(
          user.uid,
          {
            recordId: getCorrectionId(base.recordId),
            dayId: base.dayId,
            kind: 'correction',
            stance: saving.stance,
            arrivedCents: saving.arrivedCents,
            freeToSpendCents: saving.freeToSpendCents,
            lines: saving.lines,
          },
          removed,
        );
      }
      onClose();
    } catch (saveError) {
      const message = isOfflineFailure(saveError)
        ? CORRECT_WORDS.offline
        : getErrorMessage(
            saveError,
            'This did not correct. Nothing was changed.',
          );
      if (isMounted.current) {
        setError(message);
        setIsSaving(false);
      }
      if (saveError instanceof DayChangedElsewhere || !isMounted.current) {
        addToast({
          title: 'This day did not change',
          description: message,
          type: 'error',
        });
      }
    }
  };

  return (
    <FormSheet
      isOpen
      onClose={requestClose}
      title={CORRECT_WORDS.sheetTitle}
      actions={<ValuesEyeButton />}
    >
      {step === 'edit' && editingLine ? (
        <LineAmountView
          name={
            editingLine.name === ''
              ? DRAFT_WORDS.billFallback
              : editingLine.name
          }
          value={
            Object.hasOwn(lineInputs, editingLine.lineId)
              ? lineInputs[editingLine.lineId]
              : isHidden
                ? ''
                : centsToInputValue(editingLine.cents)
          }
          emptyText={isHidden ? MASK : undefined}
          onChange={(text) =>
            setLineInputs((current) => ({
              ...current,
              [editingLine.lineId]: text,
            }))
          }
          onBack={() => setEditingLineId(null)}
          plannedCents={editingLine.cents}
          footerNote={blocker?.text ?? null}
        />
      ) : step === 'edit' ? (
        <div className='space-y-4'>
          <PayHoursField
            pay={isFromBank ? null : toPayHours(payLine)}
            hours={hours}
            isAmountSaved={!isAmountOpen && amount !== ''}
            onHours={(worked, text) => {
              setHours(worked);
              setIsAmountOpen(false);
              changeAmount(text);
            }}
          >
            {() => (
              <AmountHero
                label={CONFIRM_WORDS.amount}
                value={isHidden && !isAmountOpen ? '' : amount}
                emptyText={isHidden && !isAmountOpen ? MASK : undefined}
                onChange={(text) => {
                  setIsAmountOpen(true);
                  setHours('');
                  changeAmount(text);
                }}
                suffix={
                  <p className='font-medium'>
                    {DRAFT_WORDS.dayLeft}{' '}
                    <SensitiveValue>
                      {formatCents(
                        rest > 0 ? remainder : Math.max(0, remainder),
                      )}
                    </SensitiveValue>
                    {arrivedCents !== null && (
                      <span className='text-muted-foreground font-normal'>
                        {' '}
                        of{' '}
                        <SensitiveValue>
                          {formatCents(arrivedCents)}
                        </SensitiveValue>
                      </span>
                    )}
                  </p>
                }
              />
            )}
          </PayHoursField>
          {rest > 0 && (
            <InlineNotice
              tone='warning'
              title={
                isHidden
                  ? CORRECT_HIDDEN_WORDS.shortTitle
                  : CORRECT_COVER_WORDS.shortTitle(formatCents(gap))
              }
            >
              {heldCover > 0 ? (
                <MaskedText>
                  {CORRECT_COVER_WORDS.shortBeyondCover(formatCents(heldCover))}
                </MaskedText>
              ) : (
                CORRECT_COVER_WORDS.shortBody
              )}
            </InlineNotice>
          )}
          {gap > 0 && (
            <ActionSection caption={CONFIRM_FLOW_WORDS.coverCaption}>
              <div className='border-border rounded-2xl border p-3'>
                <CoverCard
                  id={coverId}
                  gapCents={gap}
                  coverableCents={coverable}
                  coverCents={cover}
                  freeCents={isGivingBack || room < gap ? room : freeNowCents}
                  freeAfterCents={covering?.freeAfterCents ?? freeNowCents}
                  freeNowCents={freeNowCents}
                  note={
                    <PlanShareNote
                      className='order-last w-full'
                      isUnmatched={isPayAwayDrop(
                        isPayAway,
                        freeNowCents,
                        covering?.freeAfterCents ?? freeNowCents,
                        cover,
                      )}
                    />
                  }
                  isHidden={isHidden}
                  isDisabled={isSaving}
                  onCover={() => setCoverChoice(coverable)}
                  onUndo={() => setCoverChoice(0)}
                />
              </div>
            </ActionSection>
          )}
          {!isHidden && (undoInputs !== null || suggested.length > 0) && (
            <ActionSection caption={CONFIRM_FLOW_WORDS.suggestCaption}>
              <CutsSection
                id={cutsId}
                suggested={suggested}
                usedCount={undoInputs === null ? null : loweredCount}
                isDisabled={isSaving}
                onApply={applyCuts}
                onUndo={undoCuts}
              />
            </ActionSection>
          )}
          {base.lines.length >= RUNWAY_SEARCH_THRESHOLD && (
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={CONFIRM_FLOW_WORDS.findItem}
            />
          )}
          {visibleLines.length === 0 && (
            <p className='text-muted-foreground text-sm'>
              {CONFIRM_FLOW_WORDS.noItemMatch}
            </p>
          )}
          <LineAmountList
            onOpen={setEditingLineId}
            items={visibleLines.map((line) => ({
              id: line.lineId,
              itemId: line.itemId,
              name: line.name === '' ? DRAFT_WORDS.billFallback : line.name,
              emoji: emojiOf(line.emoji, line.itemId),
              cents:
                corrected?.lines.find((l) => l.lineId === line.lineId)?.cents ??
                line.cents,
              detail:
                Object.hasOwn(edits, line.lineId) &&
                edits[line.lineId] !== line.cents
                  ? `${CONFIRM_WORDS.planned} ${formatCents(line.cents)}`
                  : null,
            }))}
          />
          <ModalFooterActions
            note={error ?? getFooterNote(true)}
            cancelAction={
              <Button type='button' variant='secondary' onClick={requestClose}>
                Cancel
              </Button>
            }
            rightActions={
              <Button
                type='button'
                disabled={blocker !== null}
                onClick={() => setStep('review')}
              >
                {CORRECT_WORDS.review}
              </Button>
            }
          />
        </div>
      ) : (
        <div className='space-y-4'>
          <BackLink onBack={() => setStep('edit')} />
          {saving && (
            <ActionSection caption={CORRECT_WORDS.reviewTitle}>
              <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                {saving.arrivedCents !== base.arrivedCents && (
                  <BeforeAfterRow
                    isPrivate
                    title='Money that arrived'
                    before={formatCents(base.arrivedCents)}
                    after={formatCents(saving.arrivedCents)}
                    beforeLabel={CORRECT_WORDS.confirmed}
                    afterLabel={CORRECT_WORDS.corrected}
                  />
                )}
                {isFreeRowShown && (
                  <BeforeAfterRow
                    isPrivate
                    title={CORRECT_COVER_WORDS.freeRow}
                    before={formatCents(freeCents)}
                    after={formatCents(saved.freeAfterCents)}
                    beforeLabel={CORRECT_COVER_WORDS.now}
                    afterLabel={CORRECT_WORDS.corrected}
                    detail={
                      <>
                        {saving.freeToSpendCents < 0 && (
                          <p className='text-muted-foreground text-sm'>
                            <MaskedText>
                              {CORRECT_COVER_WORDS.coversDay(
                                formatCents(-saving.freeToSpendCents),
                              )}
                            </MaskedText>
                          </p>
                        )}
                        <PlanShareNote isUnmatched={!isHidden && isPayNoted} />
                      </>
                    }
                  />
                )}
                {Math.max(0, base.freeToSpendCents) !==
                  Math.max(0, saving.freeToSpendCents) && (
                  <BeforeAfterRow
                    isPrivate
                    title={DRAFT_WORDS.dayLeft}
                    before={formatCents(Math.max(0, base.freeToSpendCents))}
                    after={formatCents(Math.max(0, saving.freeToSpendCents))}
                    beforeLabel={CORRECT_WORDS.confirmed}
                    afterLabel={CORRECT_WORDS.corrected}
                  />
                )}
                {saving.changes.map((change) => {
                  const effect = [
                    !isKeptFree && Object.hasOwn(back, change.lineId)
                      ? CORRECT_WORDS.givesBack
                      : null,
                    getEffectText(change),
                  ]
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <BeforeAfterRow
                      isPrivate
                      key={change.lineId}
                      title={
                        change.name === ''
                          ? DRAFT_WORDS.billFallback
                          : change.name
                      }
                      leading={
                        <ItemBadge
                          name={change.name}
                          emoji={emojiOf(change.emoji, change.itemId)}
                          itemId={change.itemId}
                        />
                      }
                      before={formatCents(change.beforeCents)}
                      after={formatCents(change.afterCents)}
                      beforeLabel={CORRECT_WORDS.confirmed}
                      afterLabel={CORRECT_WORDS.corrected}
                      detail={
                        effect ? (
                          <p className='text-muted-foreground text-sm'>
                            <MaskedText>{effect}</MaskedText>
                          </p>
                        ) : undefined
                      }
                    />
                  );
                })}
              </ul>
              {!isFreeRowShown &&
                saving.freeToSpendCents <
                  Math.min(0, base.freeToSpendCents) && (
                  <p className='text-muted-foreground text-sm'>
                    <MaskedText>
                      {CORRECT_COVER_WORDS.freeCoversDay(
                        formatCents(-saving.freeToSpendCents),
                      )}
                    </MaskedText>
                  </p>
                )}
            </ActionSection>
          )}
          {heldNotes.map((note) => (
            <p key={note} className='text-muted-foreground text-sm'>
              <MaskedText>{note}</MaskedText>
            </p>
          ))}
          {Object.keys(back).length > 0 && (
            <Button
              type='button'
              variant='tertiary'
              className='min-h-10 w-full'
              disabled={isSaving}
              onClick={() => setIsKeptFree(!isKeptFree)}
            >
              {isKeptFree ? CORRECT_WORDS.giveItBack : CORRECT_WORDS.keepInFree}
            </Button>
          )}
          {hasUntick && (
            <InlineNotice tone='info'>
              {CORRECT_WORDS.untickedNote}
            </InlineNotice>
          )}
          {!isNoting && note === '' ? (
            <div>
              <RevealChip onClick={() => setIsNoting(true)}>
                {CORRECT_WORDS.note}
              </RevealChip>
            </div>
          ) : (
            <ActionSection caption='Note'>
              <Input
                variant='outline'
                aria-label='Note on the correction'
                autoFocus={isNoting}
                maxLength={MAX_NOTE_LENGTH}
                placeholder={CORRECT_WORDS.notePlaceholder}
                value={note}
                disabled={isSaving}
                onChange={(event) => setNote(event.target.value)}
              />
            </ActionSection>
          )}
          <ModalFooterActions
            note={error}
            cancelAction={
              <Button
                type='button'
                variant='secondary'
                onClick={requestClose}
                disabled={isSaving}
              >
                Cancel
              </Button>
            }
            rightActions={
              <Button
                type='button'
                loading={isSaving}
                disabled={isSaving || blocker !== null}
                onClick={() => void handleSave()}
              >
                {CORRECT_WORDS.save}
              </Button>
            }
          />
        </div>
      )}
    </FormSheet>
  );
}

export default CorrectSheet;
