import { DAY_MS } from '@apps/runway/engine/dates';
import { START_DAY_KEY } from '@apps/runway/engine/engineConstants';
import { getHeldFor } from '@apps/runway/engine/autoPayWrite';
import type { BillPayment } from '@apps/runway/engine/demands';
import type { Cents, DateOnly } from '@apps/runway/types';

export type BillFillKind = 'start' | 'moved' | 'pay' | 'cover';

/** One way money reaches a bill's next payment, with what the bill holds after it. */
export interface BillFillStep {
  kind: BillFillKind;
  /** The day it lands or landed; null for what was already put aside and for Free to Spend. */
  on: DateOnly | null;
  cents: Cents;
  /** What the payment has once this step is in, in the order drawn. */
  runningCents: Cents;
  /** Money that is in (a confirmed day or move, the starting amount) rather than planned. */
  isIn: boolean;
  /** A planned pay whose day has come and passed, which counts once it is confirmed. */
  isWaiting: boolean;
  /** The income day a planned or confirmed pay is for. */
  dayKey: string | null;
  /** What the plan asked of that day and its own figures could not give; for display, never taken off the running total. */
  gapCents: Cents;
}

export interface BillFillSummary {
  totalCents: Cents;
  dueOn: DateOnly;
  /** Confirmed money only. */
  setAsideCents: Cents;
  /** The day the pays and what is set aside reach the total, or null when they never do. */
  fullOn: DateOnly | null;
  /** Whole days between full and due; null when it is not full. */
  daysEarly: number | null;
  /** What is missing once Free to Spend has done what it can. */
  shortCents: Cents;
  coveredCents: Cents;
  isOnTrack: boolean;
  /** The pays worked out so far fall short of the total only because the payment is due past the days the plan has worked out. */
  isPartial: boolean;
  /** A payment due past the days worked out whose planned pays give less than their shares so far; later pays may still make it up, so it is never short. */
  behindCents: Cents;
  /** Pays still to come, counting those waiting to be confirmed. */
  remainingPays: number;
  /** Planned pays the day's own figures cannot give their full share. */
  gapPays: number;
  /** Planned pays whose day has passed without being confirmed. */
  waitingPays: number;
  /** What each remaining pay adds when they are all equal to the cent; null when they differ. */
  eachCents: Cents | null;
  /** The day of the last remaining pay. */
  lastPayOn: DateOnly | null;
}

export interface BillFill {
  steps: BillFillStep[];
  summary: BillFillSummary;
}

/** How an unpaid bill's next payment fills up: what is in, each pay still to come and what Free to Spend adds, in order with a running total, and when it is met. Null for a paid payment or one with nothing in or planned. */
export function getBillFill(
  payment: BillPayment,
  cover: { coveredCents: Cents; shortCents: Cents } | null,
  today: DateOnly,
  drafted: Readonly<Record<string, Cents>> | null = null,
): BillFill | null {
  if (payment.paid !== null || payment.totalCents <= 0) return null;
  const coveredCents = cover?.coveredCents ?? 0;
  const coverShortCents = cover?.shortCents ?? 0;
  const funded = payment.funded ?? [];
  const planned = payment.parts.filter((part) => part.cents > 0);
  if (payment.fundedCents <= 0 && planned.length === 0 && coveredCents <= 0)
    return null;

  const startCents =
    (payment.carriedInCents ?? 0) +
    funded
      .filter((entry) => entry.dayKey === START_DAY_KEY)
      .reduce((sum, entry) => sum + entry.cents, 0);
  const confirmed = [
    ...(startCents !== 0
      ? [
          {
            kind: 'start' as const,
            on: null,
            cents: startCents,
            isWaiting: false,
            isIn: true,
            dayKey: null,
            gapCents: 0,
          },
        ]
      : []),
    ...funded
      .filter((entry) => entry.dayKey !== START_DAY_KEY)
      .sort((a, b) => a.on - b.on)
      .map((entry) => ({
        kind: entry.isMoved === true ? ('moved' as const) : ('pay' as const),
        on: entry.on,
        cents: entry.cents,
        isWaiting: false,
        isIn: true,
        dayKey: entry.isMoved === true ? null : entry.dayKey,
        gapCents: 0,
      })),
  ];
  const ahead = [...planned]
    .sort((a, b) => a.day.on - b.day.on)
    .map((part) => {
      const given = drafted?.[part.day.dayKey] ?? part.cents;
      return {
        kind: 'pay' as const,
        on: part.day.on,
        cents: given,
        isWaiting: part.day.on <= today,
        isIn: false,
        dayKey: part.day.dayKey,
        gapCents: Math.max(0, part.cents - given),
      };
    });
  const free =
    coveredCents > 0
      ? [
          {
            kind: 'cover' as const,
            on: null,
            cents: coveredCents,
            isWaiting: false,
            isIn: false,
            dayKey: null,
            gapCents: 0,
          },
        ]
      : [];
  const steps = [...confirmed, ...ahead, ...free].reduce<BillFillStep[]>(
    (list, step) => [
      ...list,
      {
        ...step,
        runningCents: (list[list.length - 1]?.runningCents ?? 0) + step.cents,
      },
    ],
    [],
  );

  const reached = steps.find(
    (step) => step.kind !== 'cover' && step.runningCents >= payment.totalCents,
  );
  const fullOn = reached ? (reached.on ?? today) : null;
  const remainderCents =
    payment.totalCents - (steps[steps.length - 1]?.runningCents ?? 0);
  const gapCents = Math.max(
    0,
    planned.reduce((sum, part) => sum + part.cents, 0) -
      ahead.reduce((sum, step) => sum + step.cents, 0),
  );
  const isBeyond = payment.isBeyondHorizon === true;
  const shortCents =
    fullOn === null
      ? Math.max(
          coverShortCents,
          isBeyond ? 0 : gapCents,
          isBeyond ? 0 : remainderCents,
        )
      : coverShortCents;
  const eachAmounts = ahead.map((step) => step.cents);
  const result: BillFill = {
    steps,
    summary: {
      totalCents: payment.totalCents,
      dueOn: payment.dueOn,
      setAsideCents: confirmed.reduce((sum, step) => sum + step.cents, 0),
      fullOn,
      daysEarly:
        fullOn === null
          ? null
          : Math.max(0, Math.round((payment.dueOn - fullOn) / DAY_MS)),
      shortCents,
      coveredCents,
      isOnTrack: fullOn !== null && shortCents === 0,
      behindCents:
        fullOn === null && isBeyond && coverShortCents === 0 ? gapCents : 0,
      isPartial:
        fullOn === null && isBeyond && remainderCents > 0 && shortCents === 0,
      remainingPays: ahead.length,
      gapPays:
        gapCents > 0 ? ahead.filter((step) => step.gapCents > 0).length : 0,
      waitingPays: ahead.filter((step) => step.isWaiting).length,
      eachCents:
        eachAmounts.length > 0 &&
        Math.max(...eachAmounts) - Math.min(...eachAmounts) <= 1
          ? Math.max(...eachAmounts)
          : null,
      lastPayOn: ahead[ahead.length - 1]?.on ?? null,
    },
  };
  return result;
}

/** What marking a payment paid takes from Free to Spend, and from the money set aside for the bill's next one. */
export const getPaidEffect = (input: {
  payment: BillPayment;
  amountCents: Cents;
  billId: string;
  payments: Readonly<Record<string, readonly BillPayment[]>>;
  coveredCents: Cents;
}) => {
  const { payment, amountCents } = input;
  const heldCents = getHeldFor(payment, amountCents);
  const list = input.payments[input.billId] ?? [];
  const unpaid = list.filter((entry) => entry.paid === null);
  // Paying around an older unpaid one or a later paid one moves money on, so nothing is taken from the next.
  const isInTurn = list.every((entry) =>
    entry.paid === null
      ? entry.dueOn >= payment.dueOn
      : entry.dueOn < payment.dueOn,
  );
  const next = !isInTurn
    ? null
    : (unpaid
        .filter((later) => later.dueOn > payment.dueOn)
        .sort((a, b) => a.dueOn - b.dueOn)[0] ?? null);
  const overCents = Math.max(
    0,
    heldCents - Math.min(payment.fundedCents, payment.totalCents),
  );
  // What it takes off the next one's covered amount; spare above that amount goes first.
  const fromNextCents = next
    ? Math.max(
        0,
        Math.min(next.fundedCents, next.totalCents) -
          Math.max(0, next.fundedCents - overCents),
      )
    : 0;
  return {
    fromFreeCents: Math.max(0, amountCents - heldCents - input.coveredCents),
    uses:
      next !== null && fromNextCents > 0
        ? { cents: fromNextCents, dueOn: next.dueOn }
        : null,
  };
};
