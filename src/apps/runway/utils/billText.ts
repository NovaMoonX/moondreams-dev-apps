import {
  BILL_FILL_WORDS,
  BILL_WORDS,
  FORM_FLOW_WORDS,
  GROUP_WORDS,
  PRIORITY_DIAL_WORDS,
} from '@apps/runway/constants';
import type { BillPayment } from '@apps/runway/engine/demands';
import type { BillFillSummary } from '@apps/runway/utils/billFill';
import {
  monthlyTotal,
  toMonthlyEnvelopeCents,
  toMonthlyRange,
} from '@apps/runway/engine/groups';
import { getIntervalMonths } from '@apps/runway/engine/schedule';
import {
  describeBillRepeat,
  describeEveryMonths,
} from '@apps/runway/engine/billRepeat';
import type {
  GroupEnvelopeMember,
  GroupMember,
  GroupTotal,
} from '@apps/runway/engine/groups';
import type {
  BillFundedBy,
  Cents,
  DateOnly,
  FundingRule,
  MoneyRange,
  Priority,
  Schedule,
} from '@apps/runway/types';
import { describeCadenceLine } from '@apps/runway/utils/fundingText';
import {
  formatDateOrdinalUTC,
  formatNearDayUTC,
  formatRelativeDayUTC,
  NEAR_DAY_LIMIT,
  toDayOrdinal,
} from '@/utils/formatUtils';
import { LAST_DAY } from '@apps/runway/utils/monthDays';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';

/** What a group's bills, envelopes and goals come to in a month: "$140 to $180" in its sheet, or one figure in `format` on a list heading. */
export const describeGroupTotal = (
  range: MoneyRange,
  format: (cents: Cents) => string = formatCents,
) =>
  range.lowCents === range.highCents
    ? format(range.lowCents)
    : `${format(range.lowCents)} to ${format(range.highCents)}`;

/** What a group's heading and sheet lead with: its monthly total, or the one-time bills when those are all it has, or that it is empty. `amount` is the private part. */
export function describeGroupLead(
  total: GroupTotal,
  memberCount: number,
  format: (cents: Cents) => string = formatCents,
) {
  if (memberCount === 0)
    return { amount: null, rest: GROUP_WORDS.noBills, isOneTime: false };
  const { oneTime } = total;
  if (total.total.highCents === 0 && oneTime.count === 0 && total.uncounted > 0)
    return { amount: null, rest: GROUP_WORDS.noSetMonthly, isOneTime: false };
  if (total.total.highCents === 0 && oneTime.count > 0) {
    return {
      amount: describeGroupTotal(oneTime.range, format),
      rest:
        oneTime.count === 1 && oneTime.dueOn !== null
          ? GROUP_WORDS.oneTimeDue(formatDateOrdinalUTC(oneTime.dueOn))
          : GROUP_WORDS.oneTimeCount(oneTime.count),
      isOneTime: true,
    };
  }
  return {
    amount: describeGroupTotal(total.total, format),
    rest: 'a month',
    isOneTime: false,
  };
}

/** A list heading's lead in short money, from totals already pinned to the planned end: its kind's monthly figure, and the purpose's whole figure (`whole`) when the purpose has the other kind too and both have a regular monthly amount, so it reads "$835 of $925 a month". */
export function describeGroupHeadingLead(
  kindTotal: GroupTotal,
  total: GroupTotal,
  count: number,
  otherCount: number,
) {
  const lead = describeGroupLead(kindTotal, count, formatCentsShort);
  const hasShare =
    otherCount > 0 &&
    !lead.isOneTime &&
    lead.amount !== null &&
    kindTotal.total.highCents > 0 &&
    total.total.highCents > 0;
  return {
    ...lead,
    whole: hasShare ? describeGroupTotal(total.total, formatCentsShort) : null,
  };
}

/** The bill and envelope names a group's monthly figure stands for; every name only when none is counted (a group of one-time bills). */
export function getGroupMemberNames(
  bills: readonly (GroupMember & { name: string })[],
  envelopes: readonly (GroupEnvelopeMember & { name: string })[],
  today: number,
) {
  const counted = [
    ...bills.filter(
      (member) => monthlyTotal([member], today).total.highCents > 0,
    ),
    ...envelopes.filter(
      (member) => monthlyTotal([], today, [member]).total.highCents > 0,
    ),
  ];
  return (counted.length > 0 ? counted : [...bills, ...envelopes]).map(
    ({ name }) => name,
  );
}

/** A repeating bill's figure for a usual month and its payment; null when it is paid once, has no fixed beat or is already monthly. */
export function describeBillMonthly(amount: MoneyRange, schedule: Schedule) {
  const monthly = toMonthlyRange(amount, schedule);
  if (
    monthly === null ||
    (monthly.lowCents === amount.lowCents &&
      monthly.highCents === amount.highCents)
  ) {
    return null;
  }
  return {
    figure: describeGroupTotal(monthly, formatCentsShort),
    payment: `${
      amount.lowCents === amount.highCents
        ? formatCentsShort(amount.lowCents)
        : `${formatCentsShort(amount.lowCents)} to ${formatCentsShort(amount.highCents)}`
    } ${describeBillRepeat(schedule).toLowerCase()}`,
  };
}

/** A converted row's line: the payment first, then where the next one stands. */
export const joinPaymentAndState = (payment: string, state: string) =>
  `${payment}\u00a0· ${state.charAt(0).toLowerCase()}${state.slice(1)}`;

/** An envelope's figure for a usual month and what each time puts in ("$100 every income day"); null when its amount or beat is not fixed or it already comes monthly. */
export function describeEnvelopeMonthly(
  funding: FundingRule,
  incomeDaysPerMonth: number,
) {
  const cents = toMonthlyEnvelopeCents(funding, incomeDaysPerMonth);
  if (
    cents === null ||
    funding.amount.kind !== 'exact' ||
    funding.amount.cents === cents
  ) {
    return null;
  }
  return {
    figure: formatCentsShort(cents),
    payment: `${formatCentsShort(funding.amount.cents)} ${describeCadenceLine(funding.cadence).toLowerCase()}`,
  };
}

/** A bill that comes round less often than monthly is saved up for over the pays before it, unless it is paid all from the pay right before it is due. */
export const isSavingUpBill = (schedule: Schedule, fundedBy: BillFundedBy) =>
  getIntervalMonths(schedule) !== null && fundedBy.kind !== 'lastBefore';

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** The day a repeating schedule lands on, in its own terms ("the 10th", "the last day", "Fridays"); null when only the full date says it. */
function describeRepeatDay(schedule: Schedule, on: number) {
  const date = new Date(on);
  if (schedule.kind === 'monthly') {
    const day = schedule.monthDays[0] ?? date.getUTCDate();
    return day === LAST_DAY
      ? 'the\u00a0last\u00a0day'
      : `the\u00a0${toDayOrdinal(day)}`;
  }
  if (schedule.kind === 'weekly') return `${WEEKDAYS[date.getUTCDay()]}s`;
  return null;
}

/** When a payment falls due, as a row says it: "today", "tomorrow" or "in 3 days" inside `NEAR_DAY_LIMIT`, "yesterday" or the full date once it has passed, otherwise its repeat's day ("the 10th"); with no schedule (a one-off pay date) or no repeat day, the full date. */
export function describeDueDay(
  schedule: Schedule | null,
  on: number,
  today: number,
) {
  const days = Math.round((on - today) / 86_400_000);
  if (days < 0) return formatRelativeDayUTC(on, today, formatDateOrdinalUTC);
  if (days <= NEAR_DAY_LIMIT) {
    return formatNearDayUTC(on, today, formatDateOrdinalUTC);
  }
  const day = schedule === null ? null : describeRepeatDay(schedule, on);
  return day ?? formatDateOrdinalUTC(on);
}

/** A repeating bill's due day for its form's folded row: "The 10th of each month", "Every Friday"; null when the date itself is the answer. */
export function describeDueAnswer(schedule: Schedule, on: number) {
  const day = describeRepeatDay(schedule, on);
  if (day === null) return null;
  return schedule.kind === 'weekly'
    ? `Every ${day.slice(0, -1)}`
    : `${day.charAt(0).toUpperCase()}${day.slice(1)} of each month`;
}

function describeDueRule(schedule: Schedule) {
  const { anchor, kind, monthDays } = schedule;
  if (anchor === null) {
    return kind === 'once'
      ? 'not set yet'
      : `${describeBillRepeat(schedule).toLowerCase()}, date not set`;
  }
  const date = new Date(anchor);
  const on = formatDateOrdinalUTC(anchor);
  if (kind === 'once') return on;
  if (kind === 'weekly') return `every ${WEEKDAYS[date.getUTCDay()]}`;
  if (kind === 'everyOtherWeek')
    return `every other ${WEEKDAYS[date.getUTCDay()]}`;
  if (kind === 'monthly' || kind === 'twiceMonthly') {
    const days = (monthDays.length > 0 ? monthDays : [date.getUTCDate()]).map(
      (day) => (day === LAST_DAY ? 'last day' : toDayOrdinal(day)),
    );
    return `${days.join(' and ')} of the month`;
  }
  return `${describeBillRepeat(schedule).toLowerCase()} from ${on}`;
}

/** Both sides of a moved due date; the first dates are named only when the repeat words alone would read the same. */
export function describeDueMove(before: Schedule, after: Schedule) {
  const [from, to] = [before, after].map(describeDueRule);
  if (from !== to) return [from, to] as const;
  const dated = (schedule: Schedule) =>
    schedule.anchor === null
      ? from
      : `${from} from ${formatDateOrdinalUTC(schedule.anchor)}`;
  return [dated(before), dated(after)] as const;
}

/** When a bill falls due, in the words a row and a change entry share: "Due Dec 1", "Monthly from Dec 1" or, with no date yet, "Monthly · due date later". */
export function describeBillTiming(schedule: Schedule) {
  if (schedule.anchor === null) {
    return schedule.kind === 'once'
      ? 'Due date later'
      : `${describeBillRepeat(schedule)} · due date later`;
  }
  const start = formatDateOrdinalUTC(schedule.anchor);
  if (schedule.kind === 'once') return `Due\u00a0${start}`;
  const result = `${describeBillRepeat(schedule)} from ${start}`;
  return result;
}

/** What a bill's next payment sets aside from each income day: "$62.50 from each of the next 4 income days". */
export function describeBillFunding(
  payment: BillPayment | null,
  fundedBy: BillFundedBy,
) {
  if (!payment || payment.parts.length === 0) {
    return fundedBy.kind === 'pay' || fundedBy.kind === 'lastBefore'
      ? 'The pay you picked does not come before it is due.'
      : 'No income day comes before it is due.';
  }
  const amounts = payment.parts.map((part) => part.cents);
  const count = amounts.length;
  const first = formatCents(amounts[0]);
  if (count === 1) {
    return `${first} from the income on ${formatDateOrdinalUTC(payment.parts[0].day.on)}`;
  }
  const last = amounts[count - 1];
  const scope =
    fundedBy.kind === 'chosen'
      ? `of the ${count} days you chose`
      : fundedBy.kind === 'pay'
        ? `of the ${count} pays you picked`
        : `of the next ${count} income days`;
  const isEven = amounts.every((cents) => cents === amounts[0]);
  if (isEven) return `${first} from each ${scope}`;
  const result = `Up to ${first} from each ${scope}, ${formatCents(last)} on the last`;
  return result;
}

/** What an unpaid payment has set aside, as a short lead for its row: the figure set aside (confirmed money only), or what it is short. Nothing for a paid payment. */
export function describeBillReadiness(
  payment: BillPayment,
  cover: { coveredCents: Cents; shortCents: Cents } | null,
) {
  if (payment.paid) return { lead: null };
  const { fundedCents, totalCents } = payment;
  const shortCents = cover?.shortCents ?? 0;
  const coveredCents = cover?.coveredCents ?? 0;
  const payCount = payment.parts.filter((part) => part.cents > 0).length;
  const getLead = () => {
    if (shortCents > 0)
      return {
        text: BILL_WORDS.shortLead(formatCentsShort(shortCents)),
        isOver: true,
      };
    if (totalCents > 0 && fundedCents >= totalCents)
      return { text: BILL_WORDS.readyToPay, isOver: false };
    if (fundedCents > 0)
      return {
        text: BILL_WORDS.setAsideLead(formatCents(fundedCents)),
        isOver: false,
      };
    if (coveredCents > 0 && payCount === 0)
      return { text: BILL_WORDS.coveredLead, isOver: false };
    return null;
  };
  return { lead: getLead() };
}

/** A bill's "How it fills up" door: whether it reaches its due date and the one short line under that. While `isHidden` it is one title and nothing else, short or not. */
export function describeBillFillDoor(
  summary: BillFillSummary,
  isHidden: boolean,
  once: string | null = null,
) {
  const date = formatDateOrdinalUTC(summary.dueOn);
  const isShort =
    !isHidden && (summary.shortCents > 0 || summary.behindCents > 0);
  const isCovered =
    !isHidden &&
    !isShort &&
    summary.fullOn === null &&
    summary.coveredCents > 0;
  const getTitle = () => {
    if (isHidden) return BILL_FILL_WORDS.rowLabel;
    if (summary.behindCents > 0)
      return BILL_FILL_WORDS.behindSoFar(formatCents(summary.behindCents));
    if (summary.isPartial) return BILL_FILL_WORDS.onTrackSoFar;
    if (summary.shortCents > 0)
      return once === null
        ? BILL_FILL_WORDS.shortBy(formatCents(summary.shortCents), date)
        : BILL_FILL_WORDS.shortOnce(formatCents(summary.shortCents), once);
    if (isCovered) return BILL_FILL_WORDS.covered;
    return summary.fullOn !== null && summary.fullOn > summary.dueOn
      ? BILL_FILL_WORDS.allIn
      : BILL_FILL_WORDS.onTrack(date);
  };
  const getSub = () => {
    // Which pays fill it differs once it runs short, so none are counted while amounts are hidden.
    if (isHidden) return null;
    if (summary.waitingPays > 0)
      return BILL_FILL_WORDS.waiting(summary.waitingPays);
    if (summary.gapPays > 0) return BILL_FILL_WORDS.gapPays(summary.gapPays);
    if (summary.isPartial && summary.remainingPays > 0)
      return BILL_FILL_WORDS.paysSoFar(summary.remainingPays);
    if (summary.remainingPays > 1)
      return BILL_FILL_WORDS.morePays(
        summary.remainingPays,
        summary.eachCents === null ? null : formatCents(summary.eachCents),
      );
    if (summary.remainingPays === 1 && summary.lastPayOn !== null)
      return BILL_FILL_WORDS.onePay(formatDateOrdinalUTC(summary.lastPayOn));
    if (isCovered) return BILL_FILL_WORDS.freeFills;
    if (isShort) return BILL_FILL_WORDS.noPay;
    return summary.fullOn !== null && summary.fullOn > summary.dueOn
      ? null
      : BILL_FILL_WORDS.allIn;
  };
  return { title: getTitle(), sub: getSub(), isShort, isCovered };
}

/** The one total on a Plan view's header line: a usual month's figure, or what goals hold against what they aim for. `amount` and `whole` are the private parts. */
export function describePlanTotal(
  figure:
    | { kind: 'monthly'; total: GroupTotal }
    | { kind: 'saved'; savedCents: number; targetCents: number },
  dial: Priority = 'want',
  hasItems = false,
) {
  const isTrimmed = dial !== 'want' && hasItems;
  if (figure.kind === 'monthly') {
    return figure.total.total.highCents === 0 && !isTrimmed
      ? null
      : {
          amount: describeGroupTotal(figure.total.total),
          whole: null,
          rest: PRIORITY_DIAL_WORDS.monthRest[dial],
        };
  }
  return figure.targetCents === 0 && !isTrimmed
    ? null
    : {
        amount: formatCents(figure.savedCents),
        whole: null,
        rest: PRIORITY_DIAL_WORDS.savedRest[dial],
      };
}

/** A bill with no due date yet, which the plan sets nothing aside for. */
export const isUndatedBill = (bill: { timing: { schedule: Schedule } }) =>
  bill.timing.schedule.anchor === null;

/** When a bill is paid, as a summary: "On the due date", or "On the 1st" (the last one before it is due). */
export const describePayOnDay = (payOnDay: number | null | undefined) =>
  !payOnDay
    ? FORM_FLOW_WORDS.payOnDue
    : payOnDay === LAST_DAY
      ? FORM_FLOW_WORDS.payOnLastDay
      : FORM_FLOW_WORDS.payOnDaySummary(toDayOrdinal(payOnDay));

export { describeBillRepeat, describeEveryMonths };

const addMonthsUTC = (day: DateOnly, months: number) => {
  const date = new Date(day);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay));
};

const WEEK_MS = 7 * 86_400_000;

const getOneRepeatAhead = (schedule: Schedule, today: DateOnly) => {
  if (schedule.kind === 'weekly') return today + WEEK_MS;
  if (schedule.kind === 'everyOtherWeek') return today + 2 * WEEK_MS;
  if (schedule.kind === 'monthly' || schedule.kind === 'twiceMonthly')
    return addMonthsUTC(today, 1);
  const months = getIntervalMonths(schedule);
  return months === null ? null : addMonthsUTC(today, months);
};

/** A repeating bill's first payment day when it is further off than one repeat, so the bill reads as planned rather than ongoing; null otherwise. */
export const getPlannedStart = (
  schedule: Schedule,
  today: DateOnly,
): DateOnly | null => {
  const { anchor } = schedule;
  if (anchor === null || anchor <= today) return null;
  const bound = getOneRepeatAhead(schedule, today);
  return bound !== null && anchor > bound ? anchor : null;
};

/** The day a bill begins, as its row and every total read it: its version's day, or its first payment when that is more than one repeat away and no version of it (`anchors`) was already due by today. */
export const getBillStartsOn = (
  effectiveFrom: DateOnly,
  schedule: Schedule,
  anchors: readonly (DateOnly | null)[],
  today: DateOnly,
): DateOnly =>
  Math.max(
    effectiveFrom,
    anchors.some((anchor) => anchor !== null && anchor <= today)
      ? 0
      : (getPlannedStart(schedule, today) ?? 0),
  );
