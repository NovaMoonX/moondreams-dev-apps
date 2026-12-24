import { useEffect, useId, useRef, useState } from 'react';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { join } from '@moondreamsdev/dreamer-ui/utils';

import AmountHero from '@/components/AmountHero';
import BackLink from '@/components/BackLink';
import FoldedDateField from '@/components/FoldedDateField';
import InlineNotice from '@/components/InlineNotice';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import RevealChip from '@/components/RevealChip';
import SearchInput from '@/components/SearchInput';
import SensitiveValue, { MASK } from '@/components/SensitiveValue';
import SummaryRow from '@/components/SummaryRow';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAuth } from '@/hooks/useAuth';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { store, useAppSelector, type RootState } from '@/store';
import { useRecordedEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { fromDateInputValue, toDateInputValue } from '@/utils/dateInputUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  centsToInputValue,
  formatCents,
  formatCentsShort,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import { ActionSection } from '@apps/runway/components/ActionSection';
import {
  BlockerDoor,
  CoverCard,
  CutsSection,
} from '@apps/runway/components/ShortfallJourney';
import { LineAmountEditList } from '@apps/runway/components/LineAmounts';
import { MaskedText } from '@apps/runway/components/MaskedText';
import PayHoursField from '@apps/runway/components/PayHoursField';
import {
  CONFIRM_COVER_WORDS,
  CONFIRM_FLOW_WORDS,
  CONFIRM_WORDS,
  DRAFT_WORDS,
  FORM_FLOW_WORDS,
  PAYDAY_WORDS,
  MAX_NOTE_LENGTH,
  RUNWAY_SEARCH_THRESHOLD,
  VARIES_HINT,
} from '@apps/runway/constants';
import {
  countUnresolvedHolds,
  getProtectedLineIds,
  toRecordLines,
} from '@apps/runway/engine/confirm';
import {
  applyLineEdits,
  getCoverable,
  getLineTitle,
  getRemainder,
  suggestShortfall,
} from '@apps/runway/engine/differences';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  confirmDay,
  DayChangedElsewhere,
} from '@apps/runway/store/actions/dayActions';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectComingDays,
  selectLinkedDeposit,
  selectResolvedPlan,
  type DraftView,
} from '@apps/runway/store/selectors/runwaySelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import type { Cents, DateOnly, Stance } from '@apps/runway/types';
import { isOfflineFailure } from '@apps/runway/utils/offlineText';
import { getOneTimePayIds } from '@apps/runway/utils/payFrom';
import { selectPayLineOn, toPayHours } from '@apps/runway/utils/payHours';
import {
  createLedgerMemo,
  describeHeld,
  previewConfirm,
  previewConfirmCover,
  getPayPlanCents,
  isPayAwayDrop,
  selectIsPayAway,
} from '@apps/runway/utils/savedPreview';
import { formatRange } from '@apps/runway/utils/rangeText';

interface ConfirmFormData {
  amount: string;
  arrivedOn: string;
  note: string;
}

const readPreview = createLedgerMemo<ReturnType<typeof previewConfirm>>();
const readWholeCover =
  createLedgerMemo<ReturnType<typeof previewConfirmCover>>();
const readCutCover = createLedgerMemo<ReturnType<typeof previewConfirmCover>>();

interface ConfirmSheetProps {
  onConfirmed?: () => void;
  view: DraftView;
  stance: Stance;
  /** The amount already answered before the sheet opened. */
  receivedCents?: Cents | null;
  /** The person typed that amount themselves, so it shows while amounts are hidden. */
  isReceivedTyped?: boolean;
  receivedHours?: string;
  arrivedOn?: DateOnly;
  onClose: () => void;
}

type Blocker = { text: string; door: 'cover' | 'cuts' | null };

const toInputs = (
  edits: Record<string, Cents>,
  lines: { lineId: string }[],
): Record<string, string> =>
  Object.fromEntries(
    lines.flatMap((line) =>
      Object.hasOwn(edits, line.lineId)
        ? [[line.lineId, centsToInputValue(edits[line.lineId])] as const]
        : [],
    ),
  );

const toStartText = (cents: Cents | null) =>
  cents === null ? '' : centsToInputValue(cents);

/** Asks the amount that arrived and the day it did, and confirms the day. When less arrives it offers to cover the difference from Free to Spend and proposes what gets less; nothing moves without a tap. Needs a connection: the day and its two records are written together. */
function ConfirmSheet({
  view,
  stance,
  receivedCents = null,
  isReceivedTyped = false,
  receivedHours = '',
  arrivedOn: openingArrivedOn,
  onClose,
  onConfirmed,
}: ConfirmSheetProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { isHidden, toggle } = useValuesHidden();
  const mask = useMaskedText();
  const isMounted = useRef(true);
  const coverId = useId();
  const cutsId = useId();
  const { day, draft } = view;
  const today = todayAsUtcDate();
  const balances = useAppSelector(selectBalances);
  // The preview below reads the whole ledger, so any of it changing draws the sheet again.
  const ledger = useAppSelector((state) => state.runway);
  const emojiOf = useRecordedEmojiResolver();
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const deposit = useAppSelector((state) =>
    selectLinkedDeposit(state, day.dayKey),
  );
  const plan = useAppSelector((state) => selectResolvedPlan(state, today));
  const isVarying = day.amount.lowCents !== day.amount.highCents;
  const getStartCents = () => {
    if (deposit !== null) return -deposit.amountCents;
    return isVarying ? null : draft.moneyCents;
  };
  const initialData: ConfirmFormData = {
    amount: toStartText(receivedCents ?? getStartCents()),
    arrivedOn: toDateInputValue(openingArrivedOn ?? today),
    note: '',
  };
  const [formData, setFormData] = useState<ConfirmFormData>(initialData);
  const [hours, setHours] = useState(receivedHours);
  const payLine = useAppSelector((state) =>
    selectPayLineOn(state, day.payLineId, day.on),
  );
  const [isNoting, setIsNoting] = useState(false);
  const [isChoosing, setIsChoosing] = useState(false);
  const [lineSearch, setLineSearch] = useState('');
  const [lineInputs, setLineInputs] = useState<Record<string, string>>({});
  const [lineNotes, setLineNotes] = useState<Record<string, string>>({});
  const [coverChoice, setCoverChoice] = useState<Cents>(0);
  const [undoInputs, setUndoInputs] = useState<Record<string, string> | null>(
    null,
  );
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retypeCount, setRetypeCount] = useState(0);
  const [isAmountTyped, setIsAmountTyped] = useState(isReceivedTyped);
  const [typedLineIds, setTypedLineIds] = useState<ReadonlySet<string>>(
    new Set(),
  );

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const arrivedCents = parseMoneyToCents(formData.amount);
  const hasAmount = arrivedCents !== null && arrivedCents > 0;
  const isLink = useAppSelector((state) => selectLevel(state) === 'link');
  const isPayAway = useAppSelector((state) =>
    selectIsPayAway(state, {
      dayKey: day.dayKey,
      dayOn: day.on,
      arrivedCents: arrivedCents ?? 0,
      today,
    }),
  );
  const arrivedOn = fromDateInputValue(formData.arrivedOn) ?? null;
  const plannedText = isHidden ? null : formatCentsShort(draft.moneyCents);
  const isOneTime = getOneTimePayIds(plan).has(day.payLineId);
  const isAllHere = !isVarying && arrivedCents === draft.moneyCents;
  const difference =
    arrivedCents === null ? 0 : arrivedCents - draft.moneyCents;
  const lines = toRecordLines(draft, view.items);
  const parsedInputs = Object.entries(lineInputs).map(
    ([lineId, text]) => [lineId, parseMoneyToCents(text)] as const,
  );
  const hasBadLine = parsedInputs.some(([, cents]) => cents === null);
  const edits = Object.fromEntries(
    parsedInputs.flatMap(([lineId, cents]) =>
      cents === null ? [] : [[lineId, cents] as const],
    ),
  ) as Record<string, Cents>;
  const adjusted = applyLineEdits(lines, edits, draft.days[0]?.dayKey ?? '');
  const changedCount = adjusted.filter(
    (line, index) => line.cents !== lines[index].cents,
  ).length;
  const loweredCount = adjusted.filter(
    (line, index) => line.cents < lines[index].cents,
  ).length;
  const searchText = lineSearch.trim().toLowerCase();
  const visibleLines = adjusted
    .map((line, index) => ({ line, index }))
    .filter(
      ({ line, index }) =>
        searchText === '' ||
        line.cents !== lines[index].cents ||
        (getLineTitle(lines[index]) || 'bill')
          .toLowerCase()
          .includes(searchText),
    );
  const remainder = hasAmount ? getRemainder(arrivedCents, adjusted) : 0;
  const gap = Math.max(0, -remainder);
  // A figure filled in for the person stays behind the mask, and nothing around it says how it compares.
  const isMasked = isHidden && !isAmountTyped && formData.amount !== '';
  const isAwaitingReveal = isMasked && difference !== 0;
  const toSaveInput = (
    amountCents: Cents,
    on: DateOnly,
    lineEdits = edits,
  ) => ({
    dayId: day.dayKey,
    day,
    draft,
    names: view.items,
    stance,
    fingerprint: view.fingerprint,
    arrivedOn: on,
    arrivedCents: amountCents,
    note: null,
    edits: lineEdits,
  });
  const readRoom = (state: RootState, lineEdits = edits) =>
    previewConfirmCover(
      state,
      toSaveInput(arrivedCents ?? 0, arrivedOn ?? today, lineEdits),
      gap,
    );
  const coverKey = [day, stance, view.fingerprint, arrivedOn, arrivedCents];
  const whole =
    gap > 0 && hasAmount && !hasBadLine
      ? readWholeCover(ledger, [...coverKey, edits], () =>
          readRoom(store.getState()),
        )
      : null;
  const room = whole?.roomCents ?? 0;
  const coverable = getCoverable(gap, room);
  const isCoverGone =
    whole !== null && Math.min(coverChoice, gap) > Math.max(0, room);
  const freeNowCents = balances.freeToSpendCents;
  const cover = isCoverGone ? 0 : Math.min(coverChoice, gap);
  const rest = gap - cover;
  const isOfferingCover = rest > 0 && coverable > cover;
  // Hidden, every gap asks the same way: what Free to Spend can do would give its sign away.
  const isCoverAsked = isHidden ? rest > 0 : isOfferingCover;
  const isNoticeShown = hasAmount && difference < 0;
  const nextDayOn = comingDays.find((coming) => coming.on > day.on)?.on ?? null;
  const suggestion =
    rest > 0
      ? suggestShortfall(adjusted, rest, getProtectedLineIds(draft, nextDayOn))
      : {};
  const suggested = Object.entries(suggestion).map(([lineId, cents]) => {
    const index = adjusted.findIndex((line) => line.lineId === lineId);
    return { line: lines[index], from: adjusted[index].cents, to: cents };
  });

  const getBlocker = (): Blocker | null => {
    if (countUnresolvedHolds(draft) > 0)
      return { text: CONFIRM_WORDS.holds, door: null };
    if (!hasAmount) return { text: CONFIRM_WORDS.needsAmount, door: null };
    if (arrivedOn === null || arrivedOn > today)
      return { text: CONFIRM_WORDS.needsDate, door: null };
    if (hasBadLine) return { text: CONFIRM_WORDS.needsLineAmount, door: null };
    if (isCoverAsked)
      return {
        text: isNoticeShown
          ? CONFIRM_COVER_WORDS.needsCover
          : mask(CONFIRM_FLOW_WORDS.needsCover(formatCents(gap))),
        door: 'cover',
      };
    if (rest > 0)
      return {
        text: isNoticeShown
          ? CONFIRM_COVER_WORDS.needsCuts
          : mask(CONFIRM_FLOW_WORDS.needsCuts(formatCents(rest))),
        door: 'cuts',
      };
    return null;
  };
  const blocker = getBlocker();
  // With part covered, the figure is the save once the rest comes off the items.
  const cutEdits = {
    ...edits,
    ...suggestion,
  };
  const covering =
    cover > 0 && rest > 0
      ? readCutCover(ledger, [...coverKey, cutEdits], () =>
          readRoom(store.getState(), cutEdits),
        )
      : whole;
  const saved =
    blocker === null &&
    !isAwaitingReveal &&
    arrivedCents !== null &&
    arrivedOn !== null
      ? readPreview(
          ledger,
          [day, stance, view.fingerprint, arrivedOn, arrivedCents, edits],
          () =>
            previewConfirm(
              store.getState(),
              toSaveInput(arrivedCents, arrivedOn),
            ),
        )
      : null;
  const planCents =
    saved !== null && gap === 0 && difference >= 0
      ? getPayPlanCents(
          isLink,
          isPayAway,
          freeNowCents,
          saved.freeAfterCents,
          saved.held.reduce((sum, entry) => sum + entry.cents, 0),
        )
      : 0;
  const getCoverNote = () => {
    const afterCents = covering?.freeAfterCents ?? freeNowCents;
    if (isPayAwayDrop(isPayAway, freeNowCents, afterCents, cover))
      return CONFIRM_FLOW_WORDS.notInBankShort;
    const otherCents =
      cover > 0
        ? getPayPlanCents(isLink, isPayAway, freeNowCents, afterCents, cover)
        : 0;
    return otherCents > 0
      ? mask(CONFIRM_FLOW_WORDS.payToPlan(formatCents(otherCents), isOneTime))
      : null;
  };
  const heldNotes = describeHeld(
    saved?.held ?? [],
    new Set(
      adjusted
        .filter((line, index) => line.cents < lines[index].cents)
        .map((line) => line.itemId),
    ),
    isHidden,
  );

  const applyCuts = () => {
    setUndoInputs(lineInputs);
    setTypedLineIds(
      (current) =>
        new Set([...current].filter((lineId) => !(lineId in suggestion))),
    );
    setLineInputs((current) => ({
      ...current,
      ...toInputs(suggestion, lines),
    }));
  };

  const undoCuts = () => {
    setLineInputs(undoInputs ?? {});
    setUndoInputs(null);
  };

  const openLines = () => {
    if (
      Object.keys(lineInputs).length === 0 &&
      suggested.length > 0 &&
      !isCoverAsked
    )
      applyCuts();
    setIsChoosing(true);
  };

  const setLineInput = (lineId: string, text: string) => {
    setTypedLineIds((current) => new Set([...current, lineId]));
    setLineInputs((current) => ({ ...current, [lineId]: text }));
  };

  const handleConfirm = async () => {
    if (
      !user ||
      blocker !== null ||
      arrivedCents === null ||
      arrivedOn === null
    )
      return;
    if (cover > 0 && cover > readRoom(store.getState()).roomCents) {
      setCoverChoice(0);
      setError(CONFIRM_COVER_WORDS.coverGone);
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
        arrivedOn,
        arrivedCents,
        note: formData.note.trim() === '' ? null : formData.note.trim(),
        edits,
        lineNotes: Object.fromEntries(
          Object.entries(lineNotes).map(([lineId, text]) => [
            lineId,
            text.trim() === '' ? null : text.trim(),
          ]),
        ),
        coverCents: cover,
      });
      onConfirmed?.();
      onClose();
    } catch (confirmError) {
      const message = isOfflineFailure(confirmError)
        ? CONFIRM_WORDS.offline
        : getErrorMessage(
            confirmError,
            'This did not confirm. Nothing was changed.',
          );
      if (isMounted.current) {
        setError(message);
        setIsSaving(false);
      }
      if (confirmError instanceof DayChangedElsewhere || !isMounted.current) {
        addToast({
          title: CONFIRM_WORDS.failedTitle,
          description: message,
          type: 'error',
        });
      }
    }
  };

  const requestClose = useDiscardGuard({
    isDirty:
      JSON.stringify(formData) !== JSON.stringify(initialData) ||
      Object.keys(lineInputs).length > 0 ||
      Object.keys(lineNotes).length > 0 ||
      coverChoice > 0,
    onClose,
    isBusy: isSaving,
  });

  const setField = (patch: Partial<ConfirmFormData>) =>
    setFormData((current) => ({ ...current, ...patch }));

  const setAmount = (amount: string, isTyped = true) => {
    setIsAmountTyped(isTyped);
    setField({ amount });
    setCoverChoice(0);
    setUndoInputs(null);
  };

  const goToFix = (door: Blocker['door']) => {
    const target = document.getElementById(door === 'cover' ? coverId : cutsId);
    target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target?.focus({ preventScroll: true });
  };

  const getFooterNote = () => {
    if (error) return error;
    if (blocker === null || isAwaitingReveal) return null;
    if (blocker.door === null) return blocker.text;
    return (
      <BlockerDoor
        text={blocker.text}
        isDoor={!isChoosing}
        onOpen={() => goToFix(blocker.door)}
      />
    );
  };
  const footerNote = getFooterNote();

  const getLessBody = () => {
    if (gap === 0) return CONFIRM_FLOW_WORDS.lessFromLeft;
    if (gap === Math.abs(difference) && changedCount === 0)
      return CONFIRM_FLOW_WORDS.lessNothingLeft;
    return CONFIRM_FLOW_WORDS.lessGap(
      formatCents(gap),
      isCoverAsked && cover === 0,
    );
  };

  const getNotice = () => {
    if (!hasAmount || difference === 0 || isAwaitingReveal) return null;
    const amount = formatCents(Math.abs(difference));
    if (difference > 0) {
      return (
        <InlineNotice
          tone='success'
          title={
            <MaskedText>{CONFIRM_FLOW_WORDS.moreTitle(amount)}</MaskedText>
          }
        >
          {CONFIRM_FLOW_WORDS.moreBody}
        </InlineNotice>
      );
    }
    return (
      <InlineNotice
        tone='warning'
        title={<MaskedText>{CONFIRM_FLOW_WORDS.lessTitle(amount)}</MaskedText>}
      >
        <MaskedText>{getLessBody()}</MaskedText>
      </InlineNotice>
    );
  };

  const cutsSection = (
    <CutsSection
      id={cutsId}
      suggested={suggested.map(({ line, from, to }) => ({
        lineId: line.lineId,
        itemId: line.itemId,
        name: getLineTitle(line) || 'Bill',
        emoji: emojiOf(line.emoji, line.itemId),
        fromCents: from,
        toCents: to,
      }))}
      usedCount={undoInputs === null ? null : loweredCount}
      isDisabled={isSaving}
      onApply={applyCuts}
      onUndo={undoCuts}
    />
  );
  const hasCuts = undoInputs !== null || suggested.length > 0;

  const formBody = (
    <div className='space-y-5' data-sensitive={isVarying ? undefined : ''}>
      {day.sourceName !== null && (
        <p className='text-muted-foreground -mt-2 text-sm break-words'>
          {CONFIRM_WORDS.from(day.sourceName)}
        </p>
      )}
      <div className='space-y-3'>
        <PayHoursField
          pay={deposit === null ? toPayHours(payLine) : null}
          hours={hours}
          onHours={(worked, amount) => {
            setHours(worked);
            setAmount(amount, false);
          }}
          isDisabled={isSaving}
        >
          {(isByHours) => (
            <AmountHero
              key={retypeCount}
              focusOnOpen={retypeCount > 0}
              ways={
                (isAllHere || isMasked) && retypeCount === 0
                  ? [
                      {
                        label: CONFIRM_WORDS.different,
                        onClick: () => setRetypeCount((count) => count + 1),
                      },
                    ]
                  : []
              }
              label={CONFIRM_WORDS.amount}
              value={isMasked ? '' : formData.amount}
              emptyText={isMasked ? MASK : undefined}
              onChange={(amount) => {
                setHours('');
                setAmount(amount);
              }}
              autoFocus={isVarying && !isByHours}
              disabled={isSaving}
              hint={
                isVarying && (
                  <MaskedText>
                    {VARIES_HINT(formatRange(day.amount))}
                  </MaskedText>
                )
              }
            />
          )}
        </PayHoursField>
        {getNotice()}
      </div>
      {hasAmount && gap > 0 && !isAwaitingReveal && (
        <ActionSection caption={CONFIRM_FLOW_WORDS.coverCaption}>
          <div className='border-border rounded-2xl border p-3'>
            <CoverCard
              id={coverId}
              gapCents={gap}
              coverableCents={coverable}
              coverCents={cover}
              freeCents={room < gap ? room : freeNowCents}
              freeAfterCents={covering?.freeAfterCents ?? freeNowCents}
              freeNowCents={freeNowCents}
              note={getCoverNote()}
              isHidden={isHidden}
              isDisabled={isSaving}
              onCover={() => setCoverChoice(coverable)}
              onUndo={() => setCoverChoice(0)}
            />
          </div>
        </ActionSection>
      )}
      {!isHidden && hasAmount && hasCuts && (
        <ActionSection caption={CONFIRM_FLOW_WORDS.suggestCaption}>
          {cutsSection}
        </ActionSection>
      )}
      {hasAmount && (
        <SummaryRow
          label={CONFIRM_FLOW_WORDS.eachItem}
          ariaLabel={`${CONFIRM_FLOW_WORDS.eachItem}, ${changedCount > 0 ? FORM_FLOW_WORDS.linesChanged(changedCount) : FORM_FLOW_WORDS.linesAsPlanned}, change`}
          onClick={openLines}
        >
          {changedCount > 0
            ? FORM_FLOW_WORDS.linesChanged(changedCount)
            : FORM_FLOW_WORDS.linesAsPlanned}
        </SummaryRow>
      )}
      {heldNotes.map((note) => (
        <p key={note} className='text-muted-foreground text-sm'>
          <MaskedText>{note}</MaskedText>
        </p>
      ))}
      {planCents > 0 && (
        <p className='text-muted-foreground text-sm'>
          <MaskedText>
            {CONFIRM_FLOW_WORDS.payToPlan(formatCents(planCents), isOneTime)}
          </MaskedText>
        </p>
      )}
      <FoldedDateField
        label={PAYDAY_WORDS.arrivedOn}
        value={formData.arrivedOn}
        onChange={(arrivedOn) => setField({ arrivedOn })}
        todayValue={toDateInputValue(today)}
        max={toDateInputValue(today)}
        disabled={isSaving}
      />
      {difference !== 0 &&
        !isAwaitingReveal &&
        (!isNoting && formData.note === '' ? (
          <div>
            <RevealChip onClick={() => setIsNoting(true)}>
              {CONFIRM_WORDS.note}
            </RevealChip>
          </div>
        ) : (
          <div className='space-y-1.5'>
            <p className='text-muted-foreground text-xs'>Note</p>
            <Input
              variant='outline'
              aria-label='Note on the difference'
              autoFocus={isNoting}
              maxLength={MAX_NOTE_LENGTH}
              placeholder={CONFIRM_WORDS.notePlaceholder}
              value={formData.note}
              disabled={isSaving}
              onChange={(event) => setField({ note: event.target.value })}
            />
          </div>
        ))}
      <ModalFooterActions
        note={footerNote}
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
          isAwaitingReveal ? (
            <Button type='button' onClick={toggle}>
              {CONFIRM_COVER_WORDS.show}
            </Button>
          ) : (
            <Button
              type='button'
              loading={isSaving}
              disabled={isSaving || blocker !== null}
              onClick={() => void handleConfirm()}
            >
              {isAllHere
                ? CONFIRM_WORDS.allHere(plannedText)
                : CONFIRM_WORDS.confirm}
            </Button>
          )
        }
      />
    </div>
  );

  return (
    <FormSheet
      isOpen
      onClose={requestClose}
      title={CONFIRM_WORDS.sheetTitle(
        isVarying ? null : plannedText,
        isOneTime,
      )}
      actions={<ValuesEyeButton />}
    >
      {isChoosing && (
        <div className='space-y-3'>
          <div className='space-y-3'>
            <BackLink onBack={() => setIsChoosing(false)} />
            <div className='space-y-1'>
              <div
                className='flex flex-wrap items-baseline justify-between gap-x-3 pt-1'
                role='status'
              >
                <p className='text-muted-foreground text-sm whitespace-nowrap'>
                  {DRAFT_WORDS.dayLeft}
                </p>
                <p className='text-right whitespace-nowrap'>
                  <span
                    className={join(
                      'text-xl font-semibold tabular-nums',
                      remainder + cover < 0 &&
                        !isHidden &&
                        'text-(--runway-warning-ink)',
                    )}
                  >
                    <SensitiveValue>
                      {formatCents(remainder + cover)}
                    </SensitiveValue>
                  </span>
                  {arrivedCents !== null && (
                    <span className='text-muted-foreground text-sm'>
                      {' '}
                      of{' '}
                      <SensitiveValue>
                        {formatCents(arrivedCents)}
                      </SensitiveValue>
                    </span>
                  )}
                </p>
              </div>
            </div>
            <div className='flex flex-wrap gap-2'>
              {!isHidden && suggested.length > 0 && (
                <RevealChip onClick={applyCuts}>
                  {CONFIRM_WORDS.lowestFirst}
                </RevealChip>
              )}
              {Object.keys(lineInputs).length > 0 && (
                <RevealChip
                  onClick={() => {
                    setLineInputs({});
                    setLineNotes({});
                    setUndoInputs(null);
                  }}
                >
                  {CONFIRM_WORDS.resetLines}
                </RevealChip>
              )}
            </div>
            {adjusted.length >= RUNWAY_SEARCH_THRESHOLD && (
              <SearchInput
                value={lineSearch}
                onChange={setLineSearch}
                placeholder={CONFIRM_FLOW_WORDS.findItem}
              />
            )}
            {visibleLines.length === 0 && (
              <p className='text-muted-foreground text-sm'>
                {CONFIRM_FLOW_WORDS.noItemMatch}
              </p>
            )}
          </div>
          <LineAmountEditList
            className='max-h-[max(9rem,calc(92dvh-29rem))] [@media(max-height:499px)]:max-h-none'
            notePlaceholder={CONFIRM_WORDS.lineNotePlaceholder}
            isDisabled={isSaving}
            onChange={setLineInput}
            onNote={(lineId, text) =>
              setLineNotes((current) => ({ ...current, [lineId]: text }))
            }
            items={visibleLines.map(({ line, index }) => {
              const original = lines[index];
              return {
                id: line.lineId,
                itemId: original.itemId,
                name: getLineTitle(original) || 'Bill',
                emoji: emojiOf(original.emoji, original.itemId),
                value:
                  isHidden && !typedLineIds.has(line.lineId)
                    ? ''
                    : Object.hasOwn(lineInputs, line.lineId)
                      ? lineInputs[line.lineId]
                      : centsToInputValue(original.cents),
                placeholder: isHidden ? MASK : undefined,
                plannedCents: original.cents,
                isChanged: line.cents !== original.cents,
                note: lineNotes[line.lineId] ?? '',
              };
            })}
          />
          <ModalFooterActions
            note={footerNote}
            rightActions={
              <Button type='button' onClick={() => setIsChoosing(false)}>
                {CONFIRM_WORDS.adjustedDone}
              </Button>
            }
          />
        </div>
      )}
      <div className={join(isChoosing && 'hidden')}>{formBody}</div>
    </FormSheet>
  );
}

export default ConfirmSheet;
