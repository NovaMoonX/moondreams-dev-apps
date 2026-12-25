import type { Cents } from '@apps/runway/types';
import { useMemo, type ReactNode } from 'react';
import { useStore } from 'react-redux';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import InlineNotice from '@/components/InlineNotice';
import { NOTICE_ACTION_CLASSES } from '@/components/noticeActionClasses';
import DebugDetails from '@/components/DebugDetails';
import ChangeReadingView from '@apps/runway/components/ChangeReadingView';
import { useChangedItems } from '@apps/runway/hooks/useChangedItems';
import {
  describeGives,
  type ChangeStanding,
} from '@apps/runway/utils/describeChange';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector, type RootState } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { ActionSection } from '@apps/runway/components/ActionSection';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import {
  CHANGE_GIVES_WORDS,
  CHANGE_WORDS,
  FIX_WORDS,
  MOVED_DAY_WORDS,
} from '@apps/runway/constants';
import { DAY_MS, todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  describeHoldsBlocks,
  type HoldsBlock,
  isSameLookahead,
} from '@apps/runway/utils/lookaheadText';
import {
  previewItemShorts,
  previewLookahead,
  previewChangeSteps,
  walkedInputSteps,
  walkLayeredSteps,
  previewOverrideCarry,
  previewStanding,
  type ItemShortsReading,
  type PreviewChange,
  type PreviewDay,
  type PreviewVersion,
} from '@apps/runway/store/selectors/previewSelectors';
import {
  selectComingDays,
  selectResolvedPlan,
  selectIsMovesLoaded,
  selectIsRecordsReady,
  selectSettledKey,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import { selectSpokenFree } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  runSliced,
  useSettledReading,
  useSettledValue,
} from '@apps/runway/hooks/useSettledReading';
import { useOpenIncomeFix } from '@apps/runway/hooks/useOpenIncomeFix';
import { getOneTimeNotes } from '@apps/runway/utils/payFrom';
import {
  getAskedCents,
  getScope,
  getSubjectId,
  readChangeWords,
} from '@apps/runway/utils/changeReading';

const NO_PINNED: ReadonlySet<string> = new Set();

interface EffectPreviewProps {
  /** What is layered over the plan, as JSON of a `PreviewChange`; null while the form is not finished. */
  changeJson: string | null;
  /** Words for the empty case when a change moves no income day; an empty string says nothing at all. */
  emptyText?: string;
  /** Words for a form that is finished but has no change in it yet. */
  waitingText?: string;
  /** Folds the pays table behind a door. */
  isCompact?: boolean;
  /** What the change does, said first and in place of the plan-level notices: the form's own reading of the days it moves. */
  describeLead?: (
    days: readonly PreviewDay[],
    isHidden: boolean,
    shortfalls: readonly ReactNode[],
  ) => ReactNode;
  /** Items whose rows lead every day's card, so a reorder shows the gain beside the losses. */
  pinnedItemIds?: ReadonlySet<string>;
  /** The only items listed by name: every other item that moves is one counted line per day, and the ones left short one named line. */
  focusItemIds?: ReadonlySet<string>;
  /** Offered under a warning that says why a pay is short, so the way out is next to the problem. */
  warningActions?: ReactNode;
  /** Replaces the section's caption. */
  caption?: string;
  /** The caller's own reading, drawn first under the caption; the section stays when it is the only thing to say. */
  lead?: ReactNode;
  choices?: ReactNode;
  /** Says when the item's cost lines come up short on the pays once the change is made; null says nothing. */
  shortNote?: {
    itemId: string;
    describe: (reading: ItemShortsReading) => string | null;
  };
  /** What the change does to how far the plan holds, when the form has already worked it out. */
  holds?: { blocks: HoldsBlock[]; isSame: boolean } | null;
  /** Leaves out the standing "still comes up short" warning, for a change that does not touch the shortfall. */
  isStandingQuiet?: boolean;
  /** The preview is a whole page: its title already says what it is, and a shortfall is said once. */
  isPage?: boolean;
  onRead?: (read: { key: string; isFailed: boolean }) => void;
  onRetry?: () => void;
  /** Sets the day the change starts, offered where a later start would fit. */
  onStartFrom?: (on: number) => void;
}

const withSetCents = (
  change: PreviewChange,
  itemId: string,
  cents: Cents,
): PreviewChange => {
  const set = (version: PreviewVersion) => {
    if (version.itemId !== itemId) return version;
    const { payload } = version;
    if ('funding' in payload) {
      const amount = { kind: 'exact' as const, cents };
      return {
        ...version,
        payload: { ...payload, funding: { ...payload.funding, amount } },
      } as PreviewVersion;
    }
    if (!('amount' in payload)) return version;
    return {
      ...version,
      payload: { ...payload, amount: { lowCents: cents, highCents: cents } },
    } as PreviewVersion;
  };
  if (change.kind === 'versions')
    return { ...change, versions: change.versions.map(set) };
  return change.kind === 'version'
    ? { ...change, version: set(change.version) }
    : change;
};

/**
 * The largest whole-dollar amount from `from` up to `to` that leaves nothing short, `from` when none
 * does. The first two tries take the shortfall off the amount, which often lands on it at once.
 */
const findFit = async (
  from: Cents,
  to: Cents,
  toShort: Cents,
  getShortCents: (cents: Cents) => Promise<Cents>,
): Promise<Cents> => {
  const search = async (
    fits: Cents,
    fails: Cents,
    short: Cents,
    guesses: number,
  ): Promise<Cents> => {
    if (fails - fits <= 100) return fits;
    const guess = fails - Math.ceil(short / 100) * 100;
    const next =
      guesses > 0
        ? Math.max(fits + 100, Math.min(guess, fails - 100))
        : fits + Math.floor((fails - fits) / 200) * 100;
    const nextShort = await getShortCents(next);
    if (nextShort > 0) return search(fits, next, nextShort, guesses - 1);
    const above = next + 100;
    if (guesses <= 0 || above >= fails) return search(next, fails, short, 0);
    const aboveShort = await getShortCents(above);
    return aboveShort > 0 ? next : search(above, fails, short, 0);
  };
  return search(from, to, toShort, 2);
};

const describeFacts = (days: readonly PreviewDay[]) =>
  days.map((day) => {
    const lines = day.effect.lines.map(
      (line) =>
        `${day.names[line.key]?.name ?? line.key} ${formatCents(line.beforeCents)} → ${formatCents(line.afterCents)}`,
    );
    const shorts = day.effect.shortened.map(
      (entry) =>
        `${day.names[entry.key]?.name ?? entry.key} short ${formatCents(entry.beforeShortCents)} → ${formatCents(entry.afterShortCents)}`,
    );
    return `${formatDateOrdinalUTC(day.on)} ${day.kind}: ${[...lines, ...shorts, `free ${formatCents(day.effect.freeBeforeCents)} → ${formatCents(day.effect.freeAfterCents)}`].join(', ')}`;
  });

/** Each upcoming income day a change would move, before and after, worked out by the same engine that drafts the days. */
function EffectPreview({
  changeJson,
  emptyText,
  waitingText,
  isCompact = false,
  describeLead,
  pinnedItemIds,
  focusItemIds,
  warningActions,
  caption,
  lead = null,
  holds,
  shortNote,
  isStandingQuiet = false,
  isPage = false,
  choices,
  onStartFrom,
  onRead,
  onRetry,
}: EffectPreviewProps) {
  const today = todayAsUtcDate();
  const items = useAppSelector((state) => state.runway.items);
  const versions = useAppSelector((state) => state.runway.versions);
  const openDays = useAppSelector((state) => state.runway.days);
  const stance = useAppSelector(selectStance);
  const settledKey = useAppSelector(selectSettledKey);
  const store = useStore<RootState>();
  const isLedgerReady = useAppSelector(
    (state) => selectIsMovesLoaded(state) && selectIsRecordsReady(state),
  );
  const { isHidden } = useValuesHidden();
  const changedItems = useChangedItems(today);
  const incomeFix = useOpenIncomeFix();
  const freeNowCents = useAppSelector(selectSpokenFree);
  const settledJson = useSettledValue(changeJson);
  const settledVirtual = useMemo<PreviewChange | null>(
    () => (settledJson === null ? null : JSON.parse(settledJson)),
    [settledJson],
  );
  const virtual = changeJson;
  const ledger = useAppSelector((state) => state.runway);
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const plan = useAppSelector((state) => selectResolvedPlan(state, today));
  const oneTimeNotes = useMemo(
    () => getOneTimeNotes(comingDays, plan, stance),
    [comingDays, plan, stance],
  );
  // The note is rebuilt each render, so the slow reading depends on its item alone.
  const shortItemId = shortNote?.itemId;

  const readPreview = useMemo(() => {
    if (settledVirtual === null) return null;
    const work = async (pause: () => Promise<void>) => {
      const state = { ...store.getState(), runway: ledger };
      const inputs = await runSliced(
        walkedInputSteps(state, today, settledVirtual),
        pause,
      );
      const days = await runSliced(
        previewChangeSteps(inputs, settledVirtual),
        pause,
      );
      const { stranded } = previewOverrideCarry(
        { items, versions, openDays, today, settledKey },
        settledVirtual,
      );
      const movedNotes =
        stranded.length > 0
          ? [
              {
                tone: 'warning' as const,
                text: MOVED_DAY_WORDS.stranded(
                  stranded.length,
                  formatDateOrdinalUTC(stranded[0].expectedOn),
                ),
              },
            ]
          : [];
      await pause();
      const shortsReading =
        shortItemId === undefined
          ? null
          : previewItemShorts(inputs, settledVirtual, shortItemId);
      const isHoldsAsked = holds === undefined && isLedgerReady;
      const getOwnHolds = () => {
        const { before, after } = previewLookahead(
          state,
          today,
          settledVirtual,
        );
        return {
          blocks: describeHoldsBlocks(before, after, isHidden, oneTimeNotes),
          isSame: isSameLookahead(before, after),
          shortIds: new Set(after.horizonShort.map((short) => short.itemId)),
        };
      };
      const ownHolds = isHoldsAsked ? getOwnHolds() : null;
      await pause();
      const standing = isHidden
        ? undefined
        : previewStanding(state, today, settledVirtual);
      return {
        change: settledVirtual,
        days,
        movedNotes,
        shortsReading,
        ownHolds,
        standing,
      };
    };
    return async (pause: () => Promise<void>) => {
      const key = settledJson as string;
      try {
        const value = await work(pause);
        onRead?.({ key, isFailed: false });
        return { ...value, key };
      } catch (error) {
        // A reading that was dropped for a newer one rejects with nothing.
        if (error !== undefined) onRead?.({ key, isFailed: true });
        throw error;
      }
    };
  }, [
    settledVirtual,
    settledJson,
    onRead,
    store,
    ledger,
    items,
    versions,
    openDays,
    today,
    settledKey,
    shortItemId,
    holds,
    isLedgerReady,
    isHidden,
    oneTimeNotes,
  ]);
  const preview = useSettledReading(readPreview);
  const shown = virtual === null ? null : preview.last;
  const isStale = virtual !== null && shown?.key !== virtual;
  const shownChange = shown?.change ?? null;
  const days = shown?.days ?? null;
  const shortsReading = shown?.shortsReading ?? null;
  const movedNotes = shown?.movedNotes ?? [];
  const ownHolds = shown?.ownHolds ?? null;
  const standing = shown?.standing;
  const holdsText = holds === undefined ? ownHolds : holds;

  const shortText =
    shortNote === undefined || shortsReading === null
      ? null
      : shortNote.describe(shortsReading);

  const getReading = (
    readDays: readonly PreviewDay[] | null,
    readStanding: typeof standing,
  ) => {
    if (virtual === null || readDays === null || readDays.length === 0)
      return null;
    return readChangeWords({
      change: shownChange as PreviewChange,
      pays: readDays,
      versions,
      changedItems,
      today,
      isHidden,
      standing: readStanding,
      freeNowCents,
      isNewlyShort:
        holdsText?.blocks.some(
          (block) => block.tone === 'warning' && block.isStanding !== true,
        ) ?? false,
      leadIds: new Set([
        ...(pinnedItemIds ?? NO_PINNED),
        ...(focusItemIds ?? NO_PINNED),
      ]),
    });
  };
  const reading = getReading(days, standing);
  const subjectId = shownChange && getSubjectId(shownChange);
  const asked = shownChange && getAskedCents(shownChange, subjectId, versions);
  const beforeCents = asked?.beforeCents ?? 0;
  const afterCents = asked?.afterCents ?? 0;
  const shortCents = reading?.shortCents ?? 0;
  const shortOn = reading?.shortOn ?? null;
  const isShortOnce = reading?.isShortOnce ?? false;
  const readWay = useMemo(() => {
    if (
      isHidden ||
      preview.isPending ||
      shortCents === 0 ||
      shownChange === null ||
      days === null ||
      subjectId === null ||
      afterCents <= beforeCents
    )
      return null;
    return async (pause: () => Promise<void>) => {
      const state = { ...store.getState(), runway: ledger };
      const describeTried = (
        pays: PreviewDay[],
        tried: PreviewChange,
        standingAt?: ChangeStanding,
      ) =>
        describeGives({
          pays,
          items: changedItems,
          subject: { itemId: subjectId, name: '' },
          scope: getScope(tried),
          isHidden: false,
          standing: standingAt,
        }).shortCents;
      // A shortfall only grows with the amount, so a kind the asked amount is not short of is never looked at.
      const payShort = describeTried(days, shownChange);
      const isBillShort = shortCents > payShort;
      const getShortCents = async (cents: Cents) => {
        const tried = withSetCents(shownChange, subjectId, cents);
        await pause();
        const pays =
          payShort > 0
            ? await runSliced(
                previewChangeSteps(
                  await runSliced(walkedInputSteps(state, today, tried), pause),
                  tried,
                ),
                pause,
              )
            : days;
        const linesShort = payShort > 0 ? describeTried(pays, tried) : 0;
        if (linesShort > 0 || !isBillShort) return linesShort;
        await runSliced(walkLayeredSteps(state, today, tried), pause);
        await pause();
        return describeTried(pays, tried, previewStanding(state, today, tried));
      };
      const fit = await findFit(
        beforeCents,
        afterCents,
        shortCents,
        getShortCents,
      );
      // Something already short before the change stays short at any amount.
      const isAlreadyShort =
        days.some((day) =>
          [...day.effect.lines, ...day.effect.shortened].some(
            (entry) => (entry.beforeShortCents ?? 0) > 0,
          ),
        ) ||
        Object.values(standing?.bills ?? {}).some(
          (bill) => bill.beforeCents > 0,
        );
      const fits = isAlreadyShort
        ? CHANGE_GIVES_WORDS.amountAdds
        : CHANGE_GIVES_WORDS.amountFits;
      if (fit > beforeCents)
        return {
          text: fits(formatCentsShort(fit)),
          start: null,
        };
      if (shortOn === null) return null;
      const on = formatDateOrdinalUTC(shortOn);
      return {
        text: CHANGE_GIVES_WORDS.noRaiseFits(on),
        start: isShortOnce
          ? {
              text: CHANGE_GIVES_WORDS.startAfter(on),
              on: shortOn + DAY_MS,
            }
          : null,
      };
    };
  }, [
    isHidden,
    preview.isPending,
    standing,
    shortCents,
    shortOn,
    isShortOnce,
    shownChange,
    subjectId,
    beforeCents,
    afterCents,
    days,
    ledger,
    changedItems,
    store,
    today,
  ]);
  const way = useSettledReading(readWay);

  // A page's warnings come from its form, which works them out the same way.
  const isWorking = virtual !== null && (days === null || holds === null);
  const getBody = () => {
    if (isPage && isWorking) {
      return (
        <p role='status' className='text-muted-foreground min-h-24 text-sm'>
          {CHANGE_WORDS.previewWorking}
        </p>
      );
    }
    if (virtual === null || days === null) {
      return waitingText === undefined ? null : (
        <p className='text-muted-foreground text-sm'>{waitingText}</p>
      );
    }
    if (days.length === 0) {
      if (shortText !== null) return null;
      const isWarned = holdsText?.blocks.some(
        (block) =>
          block.tone === 'warning' && !(isHidden && block.isStanding === true),
      );
      if (isWarned) return null;
      if (describeLead !== undefined && holdsText?.isSame !== true) return null;
      if (emptyText === '') return null;
      return emptyText ? (
        <InlineNotice tone='info'>
          <MaskedText>{emptyText}</MaskedText>
        </InlineNotice>
      ) : (
        <p className='text-muted-foreground text-sm'>
          {CHANGE_WORDS.previewNone}
        </p>
      );
    }
    if (reading === null) return null;
    return (
      <div className='space-y-3'>
        <ChangeReadingView
          reading={reading}
          way={way.value}
          isWayPending={way.isPending}
          onStartFrom={onStartFrom}
          isCompact={isCompact}
          isSentenceShown={describeLead === undefined}
        >
          {choices}
        </ChangeReadingView>
        {!isHidden && (
          <DebugDetails
            title={CHANGE_GIVES_WORDS.debugTitle}
            message={CHANGE_GIVES_WORDS.debugMessage(days.length)}
            facts={describeFacts(days)}
          />
        )}
      </div>
    );
  };

  const isLeadShown =
    describeLead !== undefined && days !== null && days.length > 0;
  // The warning already says what the event is short by its date, so the pays' own split is not a second figure.
  const isShortSaid =
    ownHolds !== null &&
    shortNote !== undefined &&
    ownHolds.shortIds.has(shortNote.itemId) &&
    ownHolds.blocks.some(
      (block) => block.tone === 'warning' && block.itemId === shortNote.itemId,
    );
  const noteText = isShortSaid ? null : shortText;
  const shownBlocks =
    holdsText && !(isCompact && holdsText.isSame)
      ? holdsText.blocks.filter(
          (block) =>
            (describeLead === undefined || block.tone === 'warning') &&
            !(isStandingQuiet && block.isStanding === true) &&
            !(isHidden && block.isStanding === true) &&
            // A page is about this change alone, and says its shortfall once.
            !(isPage && block.isStanding === true) &&
            !(
              isPage &&
              (reading?.shortCents ?? 0) > 0 &&
              block.tone === 'warning' &&
              !block.isIncomeFix
            ) &&
            !(
              block.isStanding === true &&
              noteText !== null &&
              block.standingItemId === shortNote?.itemId
            ),
        )
      : [];
  const renderFigure = (block: (typeof shownBlocks)[number]) =>
    block.figure === null ? (
      block.text
    ) : (
      <>
        {block.text.slice(0, block.text.indexOf(block.figure))}
        <strong className='whitespace-nowrap text-(--runway-warning-ink)'>
          {block.figure}
        </strong>
        {block.text.slice(
          block.text.indexOf(block.figure) + block.figure.length,
        )}
      </>
    );
  const isLeadFirst = isLeadShown && !isHidden;
  const leadShortfalls = isLeadFirst
    ? shownBlocks.map((block) => (
        <span key={block.text}>{renderFigure(block)}</span>
      ))
    : [];

  const getFailure = () => (
    <div className='space-y-2'>
      <InlineNotice tone='warning'>{CHANGE_WORDS.previewFailed}</InlineNotice>
      <DebugDetails message={String(preview.error)} />
      <Button
        type='button'
        variant='secondary'
        onClick={() => {
          preview.retry();
          onRetry?.();
        }}
      >
        {CHANGE_WORDS.previewRetry}
      </Button>
    </div>
  );
  const body = preview.error ? getFailure() : getBody();
  if (
    body === null &&
    movedNotes.length === 0 &&
    shownBlocks.length === 0 &&
    noteText === null &&
    !isLeadShown &&
    lead === null
  ) {
    return null;
  }
  const hasNote = shownBlocks.some((block) => block.hasNote === true);

  return (
    <ActionSection
      caption={isPage ? '' : (caption ?? CHANGE_WORDS.previewHeading)}
    >
      {isPage && isStale && days !== null && !preview.error && (
        <p role='status' className='text-muted-foreground text-sm'>
          {CHANGE_WORDS.previewWorking}
        </p>
      )}
      <div
        className={join(
          'contents',
          isPage && isStale && !preview.error && '*:opacity-50',
        )}
        inert={isPage && isStale && !preview.error}
      >
        {lead}
        {isLeadShown &&
          isHidden &&
          shownBlocks.map((block) => <NeedsALookRow key={block.text} />)}
        {isLeadShown && describeLead(days, isHidden, leadShortfalls)}
        {body}
        {movedNotes.map((note) => (
          <InlineNotice key={note.text} tone={note.tone}>
            {note.text}
          </InlineNotice>
        ))}
        {noteText !== null && !isHidden && (
          <div data-change-warning=''>
            <InlineNotice tone='warning'>
              <MaskedText>{noteText}</MaskedText>
            </InlineNotice>
          </div>
        )}
        {!isLeadShown &&
          shownBlocks.map((block) =>
            isHidden && block.tone === 'warning' ? (
              <div key={block.text} data-change-warning=''>
                <NeedsALookRow />
              </div>
            ) : (
              <div
                key={block.text}
                data-change-warning={block.tone === 'warning' ? '' : undefined}
              >
                <InlineNotice tone={block.isStanding ? 'warning' : block.tone}>
                  {renderFigure(block)}
                  {block.isIncomeFix && (
                    <Button
                      type='button'
                      size='sm'
                      className={join(
                        'mt-2',
                        NOTICE_ACTION_CLASSES[
                          block.isStanding ? 'warning' : block.tone
                        ],
                      )}
                      onClick={incomeFix.open}
                    >
                      {incomeFix.hasEndingPay
                        ? FIX_WORDS.openIncomeEnd
                        : FIX_WORDS.addIncome}
                    </Button>
                  )}
                </InlineNotice>
              </div>
            ),
          )}
        {hasNote && !isHidden && warningActions}
      </div>
    </ActionSection>
  );
}

export default EffectPreview;
