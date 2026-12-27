// Generated from src/apps/runway/engine/hourlyPay.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type { Hourly, MoneyRange, Schedule } from '../runwayTypes.js';

const PAYS_A_YEAR = {
  weekly: 52,
  everyOtherWeek: 26,
  twiceMonthly: 24,
  monthly: 12,
} as const;

export type PayOften = keyof typeof PAYS_A_YEAR;

export const toPayOften = (kind: Schedule['kind'] | null): PayOften | null =>
  kind !== null && kind in PAYS_A_YEAR ? (kind as PayOften) : null;

/** The paycheck a rate and a week's minutes give, in whole dollars; with no `often`, the minutes are one paycheck's. */
export const getHourlyRange = (
  { rateCents, minutesLow, minutesHigh, keepPercent }: Hourly,
  often: PayOften | null,
): MoneyRange => {
  const weeksTop = often === null ? 1 : 52;
  const weeksBottom = often === null ? 1 : PAYS_A_YEAR[often];
  // Whole numbers on both sides of one division, so no float drift reaches the cents.
  const dollarBottom = 60 * weeksBottom * 100 * 100;
  const toPay = (minutes: number) =>
    Math.floor(
      (2 * rateCents * minutes * weeksTop * keepPercent + dollarBottom) /
        (2 * dollarBottom),
    ) * 100;
  return { lowCents: toPay(minutesLow), highCents: toPay(minutesHigh) };
};

/** A pay's hours, kept only while they still give its amount; anything that changed the amount alone drops them. */
export const settleHourly = <
  P extends {
    amount: MoneyRange;
    schedule: Schedule;
    hourly?: Hourly | null;
  },
>(
  pay: P,
): P & { hourly: Hourly | null } => {
  const often = toPayOften(pay.schedule.kind);
  const hourly = pay.hourly ?? null;
  const range =
    hourly === null || often === null ? null : getHourlyRange(hourly, often);
  const isExplained =
    range !== null &&
    range.lowCents === pay.amount.lowCents &&
    range.highCents === pay.amount.highCents;
  return { ...pay, hourly: isExplained ? hourly : null };
};
