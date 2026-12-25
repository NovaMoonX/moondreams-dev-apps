import type { RootState } from '@/store';
import { extendComingDays } from '@apps/runway/engine/comingDays';
import { getGoalPaceStretches } from '@apps/runway/engine/goalTimeline';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import {
  getTimelinePace,
  isSavingFor,
  planGoalTimeline,
  type Pace,
  type PaceDay,
} from '@apps/runway/engine/pace';
import { effectiveStance, pick } from '@apps/runway/engine/stance';
import {
  getGoalPaceDial,
  getGoalPaceFunding,
} from '@apps/runway/hooks/usePriorityDial';
import {
  getPriorDays,
  selectComingDays,
  selectDayPairings,
  selectGoals,
  selectHeldByItem,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { Cents, GoalSealed, Priority } from '@apps/runway/types';

interface Part {
  day: PaceDay;
  cents: Cents;
}

/**
 * What the pays really give a goal: the walk's lines on the days it covers, the asks past them.
 * `isTrimmed` holds a walked day to its ask, for a date counted without some extras.
 */
export function toWalkedParts(
  asked: readonly Part[],
  steps: Lookahead['steps'] | null,
  goalId: string,
  isTrimmed = false,
): Part[] {
  if (steps === null) return [...asked];
  const through = steps.at(-1)?.on ?? -Infinity;
  const askedByDay = new Map(
    asked.map((part) => [part.day.dayKey, part.cents]),
  );
  const walked = steps.map((step) => {
    const given = step.lines
      .filter((line) => line.itemId === goalId)
      .reduce((sum, line) => sum + line.cents, 0);
    const cap = isTrimmed ? askedByDay.get(step.dayKey) : undefined;
    return {
      day: { dayKey: step.dayKey, on: step.on },
      cents: Math.min(given, cap ?? given),
    };
  });
  return [
    ...walked.filter((part) => part.cents > 0),
    ...asked.filter((part) => part.day.on > through),
  ];
}

/** A pace read again from what the pays give: when the target is reached and whether the date is met. */
export function getWalkedPace(pace: Pace, parts: readonly Part[]): Pace {
  if (pace.isComplete) return pace;
  const reached = parts.reduce<{ sum: Cents; day: PaceDay | null }>(
    (acc, part) => {
      const sum = acc.sum + part.cents;
      const isFirst = acc.day === null && sum >= pace.remainingCents;
      return { sum, day: isFirst ? part.day : acc.day };
    },
    { sum: 0, day: null },
  );
  const plannedByDateCents = parts
    .filter(
      (part) => pace.targetDate !== null && part.day.on <= pace.targetDate,
    )
    .reduce((sum, part) => sum + part.cents, 0);
  const isShort = plannedByDateCents < pace.remainingCents;
  const met = pace.state === 'behind' ? 'onPace' : pace.state;
  return {
    ...pace,
    reachedOn: reached.day,
    plannedByDateCents,
    state: pace.state === null ? null : isShort ? 'behind' : met,
  };
}

export interface GoalPaceInput {
  item: RootState['runway']['items'][number];
  payload: GoalSealed;
  items: RootState['runway']['items'];
  versions: RootState['runway']['versions'];
  today: number;
  comingDays: ReturnType<typeof selectComingDays>;
  dayPairings: ReturnType<typeof selectDayPairings>;
  stance: ReturnType<typeof selectStance>;
  heldCents: Cents;
  dial: Priority;
  steps: Lookahead['steps'] | null;
}

/** A goal's pace as its row shows it: the asks, then what the walked pays give. */
export function readGoalPace({
  item,
  payload,
  items,
  versions,
  today,
  comingDays,
  dayPairings,
  stance,
  heldCents,
  dial,
  steps,
}: GoalPaceInput) {
  const stretches = getGoalPaceStretches(versions, item, today, (goal) =>
    getGoalPaceFunding(goal, dial),
  );
  const priorDays = getPriorDays(
    items,
    versions,
    today,
    comingDays,
    stretches.map(({ goal }) => goal.funding),
    dayPairings,
  );
  const paceDays = extendComingDays(
    comingDays,
    items,
    versions,
    today,
    [payload.targetDate, ...stretches.map(({ goal }) => goal.targetDate)],
    dayPairings,
  ).map((day) => ({
    ...day,
    moneyCents: pick(
      effectiveStance(stance, day.stanceOverride),
      day.amount,
      'income',
    ),
  }));
  const asked = getTimelinePace(
    stretches,
    heldCents,
    paceDays,
    priorDays,
    payload,
  );
  const paceDial = getGoalPaceDial(payload, dial);
  const { contributions } = planGoalTimeline(
    stretches,
    heldCents,
    paceDays,
    priorDays,
  );
  // A goal taking what is left, or nothing, has no ask to fall short of.
  const pace =
    contributions.length === 0
      ? asked
      : getWalkedPace(
          asked,
          toWalkedParts(contributions, steps, item.id, paceDial !== null),
        );
  return {
    pace,
    paceDial,
    isSavingAhead: stretches.some((stretch) => stretch.isSaving),
  };
}

/** The same reading of one goal in a whole state, such as one with an unsaved change layered over it. */
export function readGoalPaceIn(
  state: RootState,
  today: number,
  goalId: string,
  options: Pick<GoalPaceInput, 'dial' | 'steps'> & { heldCents?: Cents },
): Pace | null {
  const goal = selectGoals(state, today).find(({ item }) => item.id === goalId);
  if (!goal) return null;
  return readGoalPace({
    item: goal.item,
    payload: goal.version.payload,
    items: state.runway.items,
    versions: state.runway.versions,
    today,
    comingDays: selectComingDays(state, today),
    dayPairings: selectDayPairings(state),
    stance: selectStance(state),
    heldCents: options.heldCents ?? selectHeldByItem(state)[goalId] ?? 0,
    dial: options.dial,
    steps: options.steps,
  }).pace;
}

export type ReachLine =
  { kind: 'on'; on: number } | { kind: 'rest' | 'never' | 'reading' } | null;

/**
 * What a goal's form says under its amount. `walked` is the row's pace for what the form holds:
 * undefined while that is still being read, null when nothing is walked (a draft, a blank field).
 */
export function readReachLine({
  goal,
  walked,
  asked,
}: {
  goal: Pick<GoalSealed, 'state' | 'funding'>;
  walked: Pace | null | undefined;
  asked: () => Pace;
}): ReachLine {
  if (!isSavingFor(goal)) return null;
  if (goal.funding.amount.kind === 'rest') return { kind: 'rest' };
  if (walked === undefined) return { kind: 'reading' };
  const pace = walked ?? asked();
  if (pace.isComplete) return null;
  if (pace.reachedOn) return { kind: 'on', on: pace.reachedOn.on };
  // The asks alone can't say the pays fall short.
  return walked ? { kind: 'never' } : null;
}
