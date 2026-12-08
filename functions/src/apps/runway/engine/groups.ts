// Generated from src/apps/runway/engine/groups.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type {
  FundingPay,
  Cents,
  Ending,
  FundingRule,
  MoneyRange,
  Schedule,
} from '../runwayTypes.js';

import { getIntervalMonths } from './schedule.js';

export interface GroupMember {
  amount: MoneyRange;
  schedule: Schedule;
  /** The first day the bill is in the plan, so a bill that has not begun by the month counts nothing. */
  startsOn: number;
  ending: Ending;
}

export interface GroupEnvelopeMember {
  funding: FundingRule;
  /** The first day the envelope is in the plan. */
  startsOn: number;
  /** The last day it is in the plan; it counts nothing in a month after it. */
  endedAt?: number | null;
  /** The income days a usual month holds for the pay its rule counts (`getIncomeDaysPerMonth`). */
  incomeDaysPerMonth: number;
}

export interface GroupTotal {
  total: MoneyRange;
  /** Bills and envelopes with no regular beat or no fixed amount, which no monthly figure can stand for; they are named, never counted as 0 silently. */
  uncounted: number;
  /** Bills due once, still ahead: a usual month does not include them, so they are named beside the total. */
  oneTime: { count: number; range: MoneyRange; dueOn: number | null };
}

/** Times per month as a ratio; null for a schedule with no fixed beat. */
const getMonthlyFactor = (schedule: Schedule): [number, number] | null => {
  const { kind } = schedule;
  const interval = getIntervalMonths(schedule);
  if (interval !== null) return [1, interval];
  if (kind === 'weekly') return [52, 12];
  if (kind === 'everyOtherWeek') return [26, 12];
  if (kind === 'twiceMonthly') return [2, 1];
  if (kind === 'monthly') return [1, 1];
  return null;
};

/** What one payment's range comes to in a usual month at the schedule's beat; null for a bill paid once or with no fixed beat. */
export function toMonthlyRange(
  amount: MoneyRange,
  schedule: Schedule,
): MoneyRange | null {
  const factor = getMonthlyFactor(schedule);
  if (!factor) return null;
  const scale = (cents: Cents): Cents =>
    Math.round((cents * factor[0]) / factor[1]);
  return {
    lowCents: scale(amount.lowCents),
    highCents: scale(amount.highCents),
  };
}

const CALENDAR_FACTORS: Record<string, [number, number]> = {
  weekly: [52, 12],
  every2Weeks: [26, 12],
  twiceMonthly: [2, 1],
  monthly: [1, 1],
  yearly: [1, 12],
};

/** How many income days a usual month holds: each live pay line at its monthly beat, a one-off or irregular line at none; only one source's lines when `sourceId` is given, and only one pay when `pay` is (one a month when it names a day of the month); a line that carries no shares counts only when `pay` names it. */
export function getIncomeDaysPerMonth(
  lines: readonly (Pick<GroupMember, 'schedule' | 'startsOn' | 'ending'> & {
    sourceId: string;
    payLineId?: string;
    carriesNoShares?: boolean;
  })[],
  on: number,
  sourceId: string | null = null,
  pay: FundingPay | null = null,
): number {
  const day = new Date(on);
  const monthStart = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1);
  const nextMonth = Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 1);
  return lines
    .filter((line) => sourceId === null || line.sourceId === sourceId)
    .filter((line) => pay === null || line.payLineId === pay.payLineId)
    .filter((line) => pay !== null || line.carriesNoShares !== true)
    .reduce((total, { schedule, startsOn, ending }) => {
      const beat = getMonthlyFactor(schedule);
      const factor =
        beat && pay?.monthDay != null ? ([1, beat[1]] as const) : beat;
      const isLive =
        startsOn < nextMonth &&
        (ending.onDate === null || ending.onDate >= monthStart);
      return factor && isLive ? total + factor[0] / factor[1] : total;
    }, 0);
}

/** An envelope's fixed amount for a usual month as a ratio (nothing for one nothing goes into); null when its amount or beat is not fixed. */
const getEnvelopeWeight = ({
  funding,
  incomeDaysPerMonth,
}: GroupEnvelopeMember): [number, number] | null => {
  const { cadence } = funding;
  if (cadence.kind === 'none') return [0, 1];
  if (funding.amount.kind !== 'exact') return null;
  if (cadence.kind === 'calendar')
    return CALENDAR_FACTORS[cadence.period] ?? null;
  if (incomeDaysPerMonth === 0) return null;
  if (cadence.kind === 'everyIncomeDay') return [incomeDaysPerMonth, 1];
  if (cadence.kind === 'everyNth') return [incomeDaysPerMonth, cadence.n];
  return null;
};

/** An envelope's exact amount for a usual month, the way `monthlyTotal` counts it; null when its amount or beat is not fixed. */
export function toMonthlyEnvelopeCents(
  funding: FundingRule,
  incomeDaysPerMonth: number,
): Cents | null {
  const weight = getEnvelopeWeight({
    funding,
    startsOn: 0,
    incomeDaysPerMonth,
  });
  return weight && funding.amount.kind === 'exact'
    ? Math.round((funding.amount.cents * weight[0]) / weight[1])
    : null;
}

/**
 * What a group's bills, envelopes and goals come to in a usual month: each repeating bill at its monthly
 * average, each envelope with an exact amount and a regular beat at what it gets in a month
 * (an income-day envelope with no regular pay to count is left out), nothing for an item that has
 * not begun or has ended by the month holding `on`. A one-time bill is not part of a usual month;
 * it is reported apart. Low and high ends add up separately and round once, so the total never
 * drifts from the parts.
 */
export function monthlyTotal(
  members: readonly GroupMember[],
  on: number,
  envelopes: readonly GroupEnvelopeMember[] = [],
): GroupTotal {
  const day = new Date(on);
  const monthStart = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1);
  const nextMonth = Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 1);
  const isLive = ({ startsOn, ending }: GroupMember) =>
    startsOn < nextMonth &&
    (ending.onDate === null || ending.onDate >= monthStart);
  const isOnce = ({ schedule }: GroupMember) => schedule.kind === 'once';
  const weights = members.map((member): [number, number] | null => {
    if (!isLive(member) || isOnce(member)) return [0, 1];
    return getMonthlyFactor(member.schedule);
  });
  const hasBegun = ({
    startsOn,
    endedAt,
    funding: { cadence },
  }: GroupEnvelopeMember) =>
    startsOn < nextMonth &&
    (endedAt == null || endedAt >= monthStart) &&
    (cadence.kind !== 'calendar' ||
      cadence.startsOn === null ||
      cadence.startsOn < nextMonth);
  const envelopeWeights = envelopes.map((envelope) =>
    hasBegun(envelope) ? getEnvelopeWeight(envelope) : [0, 1],
  );
  const envelopeCents = (envelope: GroupEnvelopeMember): Cents =>
    envelope.funding.amount.kind === 'exact'
      ? envelope.funding.amount.cents
      : 0;
  const sum = (end: 'lowCents' | 'highCents'): Cents =>
    Math.round(
      members.reduce((total, member, index) => {
        const weight = weights[index] ?? [0, 1];
        return total + (member.amount[end] * weight[0]) / weight[1];
      }, 0) +
        envelopes.reduce((total, envelope, index) => {
          const weight = envelopeWeights[index] ?? [0, 1];
          return total + (envelopeCents(envelope) * weight[0]) / weight[1];
        }, 0),
    );
  const ahead = members.filter(
    (member) =>
      isOnce(member) &&
      member.schedule.anchor !== null &&
      member.schedule.anchor >= on,
  );
  const sumAhead = (end: 'lowCents' | 'highCents'): Cents =>
    ahead.reduce((total, { amount }) => total + amount[end], 0);
  return {
    total: { lowCents: sum('lowCents'), highCents: sum('highCents') },
    uncounted:
      weights.filter((weight) => weight === null).length +
      envelopeWeights.filter((weight) => weight === null).length,
    oneTime: {
      count: ahead.length,
      range: {
        lowCents: sumAhead('lowCents'),
        highCents: sumAhead('highCents'),
      },
      dueOn:
        ahead.length === 0
          ? null
          : Math.min(...ahead.map(({ schedule }) => schedule.anchor ?? on)),
    },
  };
}
