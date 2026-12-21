import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { useStore } from 'react-redux';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import InlineNotice from '@/components/InlineNotice';
import { NOTICE_ACTION_CLASSES } from '@/components/noticeActionClasses';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import ShowMoreButton from '@/components/ShowMoreButton';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector, type RootState } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { ActionSection } from '@apps/runway/components/ActionSection';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { formatCents } from '@/utils/moneyUtils';
import {
  CHANGE_WORDS,
  COMPACT_MOVE_WORDS,
  EFFECT_FOCUS_WORDS,
  EFFECT_FOLD_WORDS,
  FIX_WORDS,
  FORM_FLOW_WORDS,
  MOVED_DAY_WORDS,
  PREVIEW_SHOWN,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  describeHoldsBlocks,
  type HoldsBlock,
  isSameLookahead,
} from '@apps/runway/utils/lookaheadText';
import {
  previewChange,
  previewItemShorts,
  previewLookahead,
  previewOverrideCarry,
  type ItemShortsReading,
  type PreviewChange,
  type PreviewDay,
} from '@apps/runway/store/selectors/previewSelectors';
import {
  selectBillProgress,
  selectComingDays,
  selectResolvedPlan,
  selectIsMovesLoaded,
  selectIsRecordsReady,
  selectDraftHeldByItem,
  selectRefillWaitingIds,
  selectSettledKey,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import { useOpenIncomeFix } from '@apps/runway/hooks/useOpenIncomeFix';
import { getOneTimeNotes } from '@apps/runway/utils/payFrom';

const MAX_LINES_SHOWN = 3;
const NO_PINNED: ReadonlySet<string> = new Set();

interface EffectPreviewProps {
  /** What is layered over the plan, as JSON of a `PreviewChange`; null while the form is not finished. */
  changeJson: string | null;
  /** Words for the empty case when a change moves no income day; an empty string says nothing at all. */
  emptyText?: string;
  /** Words for a form that is finished but has no change in it yet. */
  waitingText?: string;
  /** One summary line with a door to each day, for a form whose subject is the change itself. */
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
  /** Says when the item's cost lines come up short on the pays once the change is made; null says nothing. */
  shortNote?: {
    itemId: string;
    describe: (reading: ItemShortsReading) => string | null;
  };
  /** What the change does to how far the plan holds, when the form has already worked it out. */
  holds?: { blocks: HoldsBlock[]; isSame: boolean } | null;
  /** Leaves out the standing "still comes up short" warning, for a change that does not touch the shortfall. */
  isStandingQuiet?: boolean;
}

interface EffectEntry {
  key: string;
  title: string;
  note: string | null;
  lines: { name: string; text: string; isWords?: boolean }[];
  free: string | null;
  detail: string | null;
}

const listNames = (names: readonly string[]) =>
  names.length <= 2
    ? names.join(' and ')
    : `${names.slice(0, 2).join(', ')}, plus ${names.length - 2} more`;

const toDayEntry = (
  day: PreviewDay,
  pinned: ReadonlySet<string>,
  focus: ReadonlySet<string> | null,
): EffectEntry => {
  const allLines =
    day.kind === 'changed'
      ? [...day.effect.lines].sort(
          (a, b) => Number(pinned.has(b.itemId)) - Number(pinned.has(a.itemId)),
        )
      : [];
  const allShortened = day.kind === 'changed' ? day.effect.shortened : [];
  const isFocused = (itemId: string) => focus === null || focus.has(itemId);
  const lines = allLines.filter((line) => isFocused(line.itemId));
  const others = allLines.filter((line) => !isFocused(line.itemId));
  const shortOthers = allShortened.filter(
    (entry) =>
      !isFocused(entry.itemId) &&
      entry.afterShortCents > entry.beforeShortCents,
  );
  const easedCount = allShortened.filter(
    (entry) =>
      !isFocused(entry.itemId) &&
      entry.afterShortCents <= entry.beforeShortCents,
  ).length;
  const getOthersText = () => {
    if (others.length === 0) return EFFECT_FOCUS_WORDS.lessShort;
    if (others.every((line) => line.afterCents === 0))
      return EFFECT_FOCUS_WORDS.toOtherPays;
    if (others.every((line) => line.afterCents > line.beforeCents))
      return EFFECT_FOCUS_WORDS.getMore;
    return EFFECT_FOCUS_WORDS.change;
  };
  const folded = [
    ...(others.length + easedCount === 0
      ? []
      : [
          {
            name: EFFECT_FOCUS_WORDS.others(others.length + easedCount),
            text: getOthersText(),
            isWords: true,
          },
        ]),
    ...(shortOthers.length === 0
      ? []
      : [
          {
            name: listNames(
              shortOthers.map(
                (entry) => day.names[entry.key]?.name ?? 'Something removed',
              ),
            ),
            text: EFFECT_FOCUS_WORDS.short(shortOthers.length),
            isWords: true,
          },
        ]),
  ];
  const shown = [
    ...lines.map((line) => ({
      name: day.names[line.key]?.name ?? 'Something removed',
      text: `${formatCents(line.beforeCents)} → ${formatCents(line.afterCents)}`,
    })),
    ...allShortened
      .filter((entry) => isFocused(entry.itemId))
      .map((entry) => ({
        name: day.names[entry.key]?.name ?? 'Something removed',
        text:
          entry.putInCents === 0 && entry.afterShortCents === 0
            ? CHANGE_WORDS.noLongerAsked(
                entry.beforeShortCents > 0
                  ? formatCents(entry.beforeShortCents)
                  : null,
              )
            : CHANGE_WORDS.putsInOf(
                formatCents(entry.putInCents),
                formatCents(entry.putInCents + entry.afterShortCents),
                entry.putInCents > 0,
              ),
        isWords: true,
      })),
    ...folded,
  ];
  const isFreeMoved =
    day.kind === 'changed' &&
    day.effect.freeBeforeCents !== day.effect.freeAfterCents;
  return {
    key: day.dayKey,
    title: `${formatDateOrdinalUTC(day.on)} · ${day.title}`,
    note:
      day.kind === 'added'
        ? CHANGE_WORDS.added
        : day.kind === 'removed'
          ? CHANGE_WORDS.removed
          : null,
    lines: shown,
    free: isFreeMoved
      ? `${formatCents(day.effect.freeBeforeCents)} → ${formatCents(day.effect.freeAfterCents)}`
      : null,
    detail: null,
  };
};

/** Days that move the same way, with nothing of their own to say, become one row; the days where money moves, or that a warning names, come first (then the no-room days), each on its own. */
const toEntries = (
  days: readonly PreviewDay[],
  pinned: ReadonlySet<string>,
  namedOn: readonly number[],
  focus: ReadonlySet<string> | null,
): EffectEntry[] => {
  const kindOf = (day: PreviewDay) =>
    day.kind !== 'changed'
      ? day.kind
      : day.effect.lines.length === 0 &&
          day.effect.shortened.length === 0 &&
          day.effect.freeBeforeCents === day.effect.freeAfterCents
        ? 'same'
        : 'own';
  const isMoved = (day: PreviewDay) =>
    day.kind === 'changed' &&
    (day.effect.lines.length > 0 ||
      day.effect.freeBeforeCents !== day.effect.freeAfterCents ||
      day.effect.shortened.some((entry) => entry.putInCents > 0) ||
      namedOn.includes(day.on));
  const ownDays = days.filter((day) => kindOf(day) === 'own');
  const byDate = (a: PreviewDay, b: PreviewDay) => a.on - b.on;
  const ranked = [
    ...ownDays.filter(isMoved),
    ...ownDays.filter((day) => !isMoved(day)),
  ];
  // The days a folded card shows first are the ones where money moved, each part kept in date order.
  const own = [
    ...ranked.slice(0, PREVIEW_SHOWN).sort(byDate),
    ...ranked.slice(PREVIEW_SHOWN).sort(byDate),
  ].map((day) => toDayEntry(day, pinned, focus));
  const folded = (['removed', 'added', 'same'] as const).flatMap((kind) => {
    const group = days.filter((day) => kindOf(day) === kind);
    if (group.length === 0) return [];
    if (group.length === 1 && kind !== 'same')
      return [toDayEntry(group[0], pinned, focus)];
    const first = formatDateOrdinalUTC(group[0].on);
    const last = formatDateOrdinalUTC(group[group.length - 1].on);
    return [
      {
        key: kind,
        title: EFFECT_FOLD_WORDS[kind](group.length),
        note: null,
        lines: [],
        free: null,
        detail: group.length > 1 ? `${first} to ${last}` : first,
      },
    ];
  });
  return [...own, ...folded];
};

/** Days a change only moves to other dates, each keeping what it leaves: pairs of a day taken away and a day added, in date order. */
const getMoves = (days: readonly PreviewDay[]) => {
  const removed = days.filter((day) => day.kind === 'removed');
  const added = days.filter((day) => day.kind === 'added');
  const isMove =
    removed.length > 0 &&
    removed.length === added.length &&
    removed.length + added.length === days.length &&
    removed.every(
      (day, index) =>
        day.effect.freeBeforeCents === added[index].effect.freeAfterCents,
    );
  return { removed, added, isMove };
};

/** What a change does when no day's "Left from this day" moves, or it only follows a day to its new date: the dates that move, or how many days change. */
const describeUnmoved = (days: readonly PreviewDay[]) => {
  const { removed, added, isMove } = getMoves(days);
  if (isMove && removed.length === 1)
    return COMPACT_MOVE_WORDS.movesTo(
      formatDateOrdinalUTC(removed[0].on),
      formatDateOrdinalUTC(added[0].on),
    );
  if (isMove)
    return COMPACT_MOVE_WORDS.manyMove(
      removed.length,
      formatDateOrdinalUTC(removed[0].on),
    );
  if (days.length === 1)
    return COMPACT_MOVE_WORDS.oneChanges(formatDateOrdinalUTC(days[0].on));
  return COMPACT_MOVE_WORDS.manyChange(
    days.length,
    formatDateOrdinalUTC(days[0].on),
  );
};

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
}: EffectPreviewProps) {
  const today = todayAsUtcDate();
  const items = useAppSelector((state) => state.runway.items);
  const versions = useAppSelector((state) => state.runway.versions);
  const openDays = useAppSelector((state) => state.runway.days);
  const stance = useAppSelector(selectStance);
  const heldByItem = useAppSelector(selectDraftHeldByItem);
  const waitingIds = useAppSelector(selectRefillWaitingIds);
  const settledKey = useAppSelector(selectSettledKey);
  const billProgress = useAppSelector(selectBillProgress);
  const store = useStore<RootState>();
  const isLedgerReady = useAppSelector(
    (state) => selectIsMovesLoaded(state) && selectIsRecordsReady(state),
  );
  const [isOpen, setIsOpen] = useState(false);
  const [isEvery, setIsEvery] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<readonly string[]>([]);
  const { isHidden } = useValuesHidden();
  const incomeFix = useOpenIncomeFix();
  const settledJson = useDeferredValue(changeJson);
  const settledVirtual = useMemo<PreviewChange | null>(
    () => (settledJson === null ? null : JSON.parse(settledJson)),
    [settledJson],
  );
  const virtual = changeJson;

  const days = useMemo(() => {
    if (settledVirtual === null) return null;
    const result = previewChange(
      {
        items,
        versions,
        openDays,
        stance,
        today,
        heldByItem,
        waitingIds,
        settledKey,
        billProgress,
      },
      settledVirtual,
    );
    return result;
  }, [
    settledVirtual,
    items,
    versions,
    openDays,
    stance,
    today,
    heldByItem,
    waitingIds,
    settledKey,
    billProgress,
  ]);

  const shortText = useMemo(() => {
    if (shortNote === undefined || settledVirtual === null) return null;
    const reading = previewItemShorts(
      {
        items,
        versions,
        openDays,
        stance,
        today,
        heldByItem,
        waitingIds,
        settledKey,
        billProgress,
      },
      settledVirtual,
      shortNote.itemId,
    );
    return shortNote.describe(reading);
  }, [
    shortNote,
    settledVirtual,
    items,
    versions,
    openDays,
    stance,
    today,
    heldByItem,
    waitingIds,
    settledKey,
    billProgress,
  ]);

  const movedNotes = useMemo(() => {
    if (settledVirtual === null) return [];
    const { carried, stranded } = previewOverrideCarry(
      { items, versions, openDays, today, settledKey },
      settledVirtual,
    );
    const result = [
      ...(carried.length > 0
        ? [
            {
              tone: 'info' as const,
              isOneCarried: carried.length === 1,
              text: MOVED_DAY_WORDS.carried(
                carried.length,
                formatDateOrdinalUTC(carried[0].from.expectedOn),
                formatDateOrdinalUTC(carried[0].to.on),
              ),
            },
          ]
        : []),
      ...(stranded.length > 0
        ? [
            {
              tone: 'warning' as const,
              isOneCarried: false,
              text: MOVED_DAY_WORDS.stranded(
                stranded.length,
                formatDateOrdinalUTC(stranded[0].expectedOn),
              ),
            },
          ]
        : []),
    ];
    return result;
  }, [settledVirtual, items, versions, openDays, today, settledKey]);

  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const plan = useAppSelector((state) => selectResolvedPlan(state, today));
  const oneTimeNotes = useMemo(
    () => getOneTimeNotes(comingDays, plan, stance),
    [comingDays, plan, stance],
  );
  const ownHolds = useMemo(() => {
    if (holds !== undefined || settledVirtual === null || !isLedgerReady)
      return null;
    const { before, after } = previewLookahead(
      store.getState(),
      today,
      settledVirtual,
    );
    const isSame = isSameLookahead(before, after);
    return {
      blocks: describeHoldsBlocks(before, after, isHidden, oneTimeNotes),
      isSame,
    };
    // The plan slices are what the lookahead reads; the store snapshot is read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    settledVirtual,
    isLedgerReady,
    today,
    items,
    versions,
    openDays,
    isHidden,
    oneTimeNotes,
    holds,
  ]);
  const holdsText = holds === undefined ? ownHolds : holds;

  const isMoveSaid =
    isCompact &&
    !isOpen &&
    days !== null &&
    getMoves(days).isMove &&
    getMoves(days).removed.length === 1;
  const isCarrySaid =
    isMoveSaid && movedNotes.some((note) => note.isOneCarried);

  const getBody = () => {
    if (virtual === null || days === null) {
      return waitingText === undefined ? null : (
        <p className='text-muted-foreground text-sm'>{waitingText}</p>
      );
    }
    if (days.length === 0) {
      if (shortText !== null) return null;
      if (holdsText?.blocks.some((block) => block.tone === 'warning'))
        return null;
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
    const entries = toEntries(
      days,
      pinnedItemIds ?? NO_PINNED,
      (holdsText?.blocks ?? []).flatMap((block) =>
        block.tone !== 'success' && block.namedOn != null
          ? [block.namedOn]
          : [],
      ),
      focusItemIds ?? null,
    );
    const isCapped =
      isCompact && isOpen && !isEvery && entries.length > PREVIEW_SHOWN;
    const shown =
      isOpen && !isCapped ? entries : entries.slice(0, PREVIEW_SHOWN);
    if (isCompact && !isOpen) {
      const first = getMoves(days).isMove
        ? undefined
        : days.find(
            (day) => day.effect.freeBeforeCents !== day.effect.freeAfterCents,
          );
      const count =
        days.length === 1
          ? FORM_FLOW_WORDS.compactOne
          : FORM_FLOW_WORDS.compactMany(days.length);
      return (
        <div className='space-y-1'>
          {first === undefined ? (
            <p className='text-sm'>
              {describeUnmoved(days)}
              {isCarrySaid && ` ${COMPACT_MOVE_WORDS.carriedWithIt}`}
            </p>
          ) : (
            <p className='text-sm'>
              {count} {formatDateOrdinalUTC(first.on)}:{' '}
              <span className='whitespace-nowrap tabular-nums'>
                <MaskedText>
                  {`${formatCents(first.effect.freeBeforeCents)} to ${formatCents(first.effect.freeAfterCents)}`}
                </MaskedText>
              </span>
              {!isHidden && ` ${FORM_FLOW_WORDS.compactLeft}`}
            </p>
          )}
          <ShowMoreButton isOpen={false} onClick={() => setIsOpen(true)}>
            {FORM_FLOW_WORDS.compactDoor}
          </ShowMoreButton>
        </div>
      );
    }
    return (
      <div className='space-y-1'>
        <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
          {shown.map((entry) => (
            <li key={entry.key} className='space-y-1 p-3 text-sm'>
              <p className='line-clamp-2 font-medium break-words'>
                {entry.title}
              </p>
              {(expandedKeys.includes(entry.key)
                ? entry.lines
                : entry.lines.slice(0, MAX_LINES_SHOWN)
              ).map((line) => (
                <p
                  key={`${line.name}:${line.text}`}
                  className={
                    line.isWords
                      ? 'space-y-0.5'
                      : 'flex items-baseline justify-between gap-x-3'
                  }
                >
                  <span
                    className={join(
                      'min-w-0 break-words',
                      line.isWords && 'block',
                    )}
                  >
                    {line.name}
                  </span>
                  <span
                    className={join(
                      'tabular-nums',
                      line.isWords
                        ? 'text-muted-foreground block'
                        : 'font-medium whitespace-nowrap',
                    )}
                  >
                    <MaskedText>{line.text}</MaskedText>
                  </span>
                </p>
              ))}
              {entry.lines.length > MAX_LINES_SHOWN && (
                <ShowMoreButton
                  isOpen={expandedKeys.includes(entry.key)}
                  onClick={() =>
                    setExpandedKeys((keys) =>
                      keys.includes(entry.key)
                        ? keys.filter((key) => key !== entry.key)
                        : [...keys, entry.key],
                    )
                  }
                >
                  {expandedKeys.includes(entry.key)
                    ? 'Show fewer'
                    : `Show ${entry.lines.length - MAX_LINES_SHOWN} more`}
                </ShowMoreButton>
              )}
              {entry.free && (
                <p className='text-muted-foreground flex items-baseline justify-between gap-3'>
                  <span>{CHANGE_WORDS.freeNow}</span>
                  <span className='whitespace-nowrap tabular-nums'>
                    <MaskedText>{entry.free}</MaskedText>
                  </span>
                </p>
              )}
              {entry.note && (
                <p className='text-muted-foreground'>{entry.note}</p>
              )}
              {entry.detail && (
                <p className='text-muted-foreground'>{entry.detail}</p>
              )}
            </li>
          ))}
        </ul>
        {isCapped && (
          <ShowMoreButton isOpen={false} onClick={() => setIsEvery(true)}>
            {`Show ${entries.length - PREVIEW_SHOWN} more`}
          </ShowMoreButton>
        )}
        {(entries.length > PREVIEW_SHOWN || isCompact) && !isCapped && (
          <ShowMoreButton
            isOpen={isOpen}
            onClick={() => {
              setIsOpen(!isOpen);
              setIsEvery(false);
            }}
          >
            {isOpen
              ? 'Show fewer'
              : `Show ${entries.length - PREVIEW_SHOWN} more`}
          </ShowMoreButton>
        )}
      </div>
    );
  };

  const isLeadShown =
    describeLead !== undefined && days !== null && days.length > 0;
  const shownBlocks =
    holdsText && !(isCompact && holdsText.isSame)
      ? holdsText.blocks.filter(
          (block) =>
            (describeLead === undefined || block.tone === 'warning') &&
            !(isStandingQuiet && block.isStanding === true) &&
            !(
              block.isStanding === true &&
              shortText !== null &&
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

  const body = getBody();
  const visibleNotes = movedNotes.filter(
    (note) => !(note.isOneCarried && isCarrySaid),
  );
  if (
    body === null &&
    visibleNotes.length === 0 &&
    shownBlocks.length === 0 &&
    shortText === null &&
    !isLeadShown &&
    lead === null
  ) {
    return null;
  }
  const hasNote = shownBlocks.some((block) => block.hasNote === true);

  return (
    <ActionSection caption={caption ?? CHANGE_WORDS.previewHeading}>
      {lead}
      {isLeadShown &&
        isHidden &&
        shownBlocks.map((block) => <NeedsALookRow key={block.text} />)}
      {isLeadShown && describeLead(days, isHidden, leadShortfalls)}
      {body}
      {visibleNotes.map((note) => (
        <InlineNotice key={note.text} tone={note.tone}>
          {note.text}
        </InlineNotice>
      ))}
      {shortText !== null && (
        <div data-change-warning=''>
          <InlineNotice tone='warning'>
            <MaskedText>{shortText}</MaskedText>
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
    </ActionSection>
  );
}

export default EffectPreview;
