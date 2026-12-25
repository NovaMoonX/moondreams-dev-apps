import type { Lookahead } from '@apps/runway/engine/lookahead';
import type { Pace, PaceDay } from '@apps/runway/engine/pace';
import type { Cents } from '@apps/runway/types';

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
