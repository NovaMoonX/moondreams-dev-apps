import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import {
  HOW_OFTEN_WORDS,
  PACE_WORDS,
  PRIORITY_DIAL_WORDS,
} from '@apps/runway/constants';
import { isSavingFor, type Pace } from '@apps/runway/engine/pace';
import type { GoalSealed, Priority } from '@apps/runway/types';

const describePace = (goal: GoalSealed, pace: Pace, isHidden: boolean) => {
  if (pace.isComplete) return PACE_WORDS.completed;
  if (!isSavingFor(goal)) return HOW_OFTEN_WORDS.notBeingAdded;
  if (goal.funding.amount.kind === 'rest') return 'Takes what is left';
  const reaches = pace.reachedOn
    ? `reaches ${formatDateOrdinalUTC(pace.reachedOn.on)}`
    : PACE_WORDS.notReached;
  // Hidden, every dated goal reads by its target day, so a behind one reads as any other.
  if (isHidden && pace.targetDate !== null)
    return `By ${formatDateOrdinalUTC(pace.targetDate)}`;
  if (pace.targetDate !== null && pace.state === 'behind') {
    const short = pace.remainingCents - pace.plannedByDateCents;
    return `${formatCentsShort(short)} short by ${formatDateOrdinalUTC(pace.targetDate)}`;
  }
  return reaches.charAt(0).toUpperCase() + reaches.slice(1);
};

/** The line a goal's row says: its pace in a few words, with what the priority dial leaves out. */
export const describeGoalPaceLine = (
  goal: GoalSealed,
  pace: Pace,
  paceDial: Priority | null,
  isHidden = false,
) =>
  `${describePace(goal, pace, isHidden)}${
    paceDial === null ||
    paceDial === 'want' ||
    !pace.reachedOn ||
    (isHidden && pace.targetDate !== null)
      ? ''
      : ` ${PRIORITY_DIAL_WORDS.paceSuffix[paceDial]}`
  }`;
