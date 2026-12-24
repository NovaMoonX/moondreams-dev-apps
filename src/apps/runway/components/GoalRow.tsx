import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useState } from 'react';

import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import ItemRow, { type ItemRowReorder } from '@apps/runway/components/ItemRow';
import GoalAccountNote from '@apps/runway/components/GoalAccountNote';
import ItemSheet from '@apps/runway/components/ItemSheet';
import {
  HOW_OFTEN_WORDS,
  ITEM_SHEET_R2_WORDS,
  PACE_WORDS,
  PLAN_SELECT_WORDS,
  PRIORITY_DIAL_WORDS,
  PRIORITY_LABELS,
  HOLDS_PROMPT_WORDS,
} from '@apps/runway/constants';
import { isSavingFor, type Pace } from '@apps/runway/engine/pace';
import type { GoalSealed, Priority } from '@apps/runway/types';
import { getExtras } from '@apps/runway/engine/parts';
import { useItemEmoji } from '@apps/runway/hooks/useItemEmoji';
import { describeFundingShort } from '@apps/runway/utils/fundingText';
import KeptInMark from '@apps/runway/components/KeptInMark';
import ShortNote from '@apps/runway/components/ShortNote';
import type { ShortRow } from '@apps/runway/utils/shortItems';
import { useIsKeptInAsked } from '@apps/runway/hooks/useHoldsPrompt';

interface GoalRowProps {
  /** On Plan's own list: a dot after the name while no account is chosen for its money. */
  hasKeptInMark?: boolean;
  goalId: string;
  goal: GoalSealed;
  pace: Pace;
  /** The dial its finish date was counted at, when that leaves an extra out. */
  paceDial?: Priority | null;
  /** What the goal holds now. */
  heldCents: number;
  today: number;
  reorder?: ItemRowReorder;
  isHighlighted?: boolean;
  isFaded?: boolean;
  /** One part of a split goal (its contribution alone), so the row shows that part and never repeats the saved figure. */
  isPart?: boolean;
  /** Words put before the pace on the row's line, such as why it is listed on a day. */
  detailLead?: string | null;
  /** When a goal not begun starts ("Starts Jan 31st, 2027"): the row's whole line, since a pace means nothing before it. */
  startsLine?: string | null;
  /** A warning elsewhere asked for this goal: its sheet is open at this step (null for the sheet itself) until `onRequestDone`. */
  request?: { step: string | null; eventId: string | null } | null;
  onRequestDone?: () => void;
  /** Set while the item is short, to say so under its row. */
  short?: ShortRow | null;
  /** While picking several: the row's tap ticks it and the chevron still opens it. */
  select?: { checked: boolean; onChange: (checked: boolean) => void };
  /** Press and hold (right-click on a computer): starts picking several with this one ticked. */
  onHold?: () => void;
}

/** The pace in a few words: "Reaches Oct 29th", "$40 short by Nov 25th". */
const describePaceShort = (goal: GoalSealed, pace: Pace) => {
  if (pace.isComplete) return PACE_WORDS.completed;
  if (!isSavingFor(goal)) return HOW_OFTEN_WORDS.notBeingAdded;
  if (goal.funding.amount.kind === 'rest') return 'Takes what is left';
  const reaches = pace.reachedOn
    ? `reaches ${formatDateOrdinalUTC(pace.reachedOn.on)}`
    : PACE_WORDS.notReached;
  if (pace.targetDate !== null && pace.state === 'behind') {
    const short = pace.remainingCents - pace.plannedByDateCents;
    return `${formatCentsShort(short)} short by ${formatDateOrdinalUTC(pace.targetDate)}`;
  }
  return reaches.charAt(0).toUpperCase() + reaches.slice(1);
};

/** A goal in the plan: its name, what it has saved and its target; it opens the goal's sheet. */
function GoalRow({
  goalId,
  goal,
  pace,
  paceDial = null,
  heldCents,
  today,
  reorder,
  isHighlighted = false,
  isFaded = false,
  isPart = false,
  detailLead = null,
  startsLine = null,
  request = null,
  onRequestDone,
  select,
  onHold,
  hasKeptInMark = false,
  short = null,
}: GoalRowProps) {
  const isMarked = useIsKeptInAsked(goalId) && hasKeptInMark;
  const [isOpen, setIsOpen] = useState(false);
  const emoji = useItemEmoji(goal.emoji, goal.groupId);
  const savedCents = Math.min(heldCents, goal.targetCents);
  const progress = `${formatCentsShort(savedCents)} of ${formatCentsShort(goal.targetCents)}`;
  const { isHidden } = useValuesHidden();
  const isBehindLine =
    !isHidden &&
    !isPart &&
    startsLine === null &&
    !pace.isComplete &&
    isSavingFor(goal) &&
    goal.funding.amount.kind !== 'rest' &&
    pace.targetDate !== null &&
    pace.state === 'behind';
  const paceLine =
    startsLine ??
    `${detailLead === null ? '' : `${detailLead} · `}${describePaceShort(goal, pace)}${
      paceDial === null || paceDial === 'want' || !pace.reachedOn
        ? ''
        : ` ${PRIORITY_DIAL_WORDS.paceSuffix[paceDial]}`
    }`;
  const funding = describeFundingShort(goal.funding, getExtras(goal), 'goal');

  return (
    <>
      <ItemRow
        name={goal.name}
        nameMark={isMarked && <KeptInMark />}
        emoji={emoji}
        detail={isPart ? funding : paceLine}
        isDetailWarning={isBehindLine && !short}
        isDetailInked
        figure={
          isPart && goal.funding.amount.kind === 'exact'
            ? formatCentsShort(goal.funding.amount.cents)
            : formatCentsShort(savedCents)
        }
        figureWord={isPart ? null : `of ${formatCentsShort(goal.targetCents)}`}
        ariaLabel={`${goal.name}, ${progress} saved. ${paceLine}. ${isMarked ? `${HOLDS_PROMPT_WORDS.unchosenMark}. ` : ''}Open`}
        onOpen={reorder ? undefined : () => setIsOpen(true)}
        reorder={reorder}
        isHighlighted={isHighlighted}
        isFaded={isFaded}
        itemId={goalId}
        tick={
          select && !reorder
            ? { ...select, label: PLAN_SELECT_WORDS.tick(goal.name) }
            : undefined
        }
        onLongPress={reorder ? undefined : onHold}
        footnote={short ? <ShortNote short={short} /> : undefined}
      />
      {(isOpen || request !== null) && (
        <ItemSheet
          itemId={goalId}
          kind='goal'
          startsAtStep={request?.step ?? undefined}
          presetEventId={request?.eventId ?? undefined}
          today={today}
          figureLabel='Saved'
          figure={formatCents(savedCents)}
          figureSuffix={`of ${formatCentsShort(goal.targetCents)}`}
          factPriority={goal.priority}
          fact={
            !isSavingFor(goal)
              ? `${PRIORITY_LABELS[goal.priority]} · ${HOW_OFTEN_WORDS.notBeingAdded.toLowerCase()}`
              : `${PRIORITY_LABELS[goal.priority]} · ${funding}`
          }
          balanceTitle={isSavingFor(goal) ? paceLine : undefined}
          extra={<GoalAccountNote goalId={goalId} />}
          quickChange={{
            label: ITEM_SHEET_R2_WORDS.change,
            step: 'target',
          }}
          onClose={() => {
            setIsOpen(false);
            if (request !== null) onRequestDone?.();
          }}
        />
      )}
    </>
  );
}

export default GoalRow;
