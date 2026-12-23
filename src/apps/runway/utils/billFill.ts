import { DAY_MS } from '@apps/runway/engine/dates';
import { START_DAY_KEY } from '@apps/runway/engine/engineConstants';
import type { BillCover } from '@apps/runway/engine/billCover';
import type { BillPayment } from '@apps/runway/engine/demands';
import type { Lookahead } from '@apps/runway/engine/lookahead';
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

/** How an unpaid bill's next payment fills up: what is in, each pay still to come and what Free to Spend adds, in order with a running total, and when it is met. Null for a paid payment, or one with nothing in, planned or short. */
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
  if (
    payment.fundedCents <= 0 &&
    planned.length === 0 &&
    coveredCents <= 0 &&
    coverShortCents <= 0
  )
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

export interface BillFillFacts {
  today: DateOnly;
  billCover: Pick<BillCover, 'payments'> | null;
  /** Null until the plan has looked ahead; the pays then count at their planned shares. */
  lookahead: Pick<Lookahead, 'steps'> | null;
  /** Every bill's payments, so late ones share the same Free to Spend. */
  payments: Readonly<Record<string, readonly BillPayment[]>>;
  /** What Mark paid would draw on; null while no money has been read. */
  freeToSpendCents: Cents | null;
}

export interface PaymentStanding {
  payment: BillPayment;
  cover: { coveredCents: Cents; shortCents: Cents } | null;
}

const toStandingKey = (billId: string, dueOn: DateOnly) => `${billId}_${dueOn}`;

const getCoverEntry = (
  billCover: BillFillFacts['billCover'],
  billId: string,
  dueOn: DateOnly,
) =>
  billCover?.payments.find(
    (entry) => entry.billId === billId && entry.dueOn === dueOn,
  ) ?? null;

const withHeld = (payment: BillPayment, heldCents: Cents): BillPayment => {
  const extraCents = heldCents - payment.fundedCents;
  if (extraCents === 0) return payment;
  return {
    ...payment,
    fundedCents: heldCents,
    carriedInCents:
      extraCents > 0 ? (payment.carriedInCents ?? 0) + extraCents : heldCents,
    funded: extraCents > 0 ? payment.funded : [],
  };
};

/** Payments past their pay-on day, on what is held now. Late ones take Free to Spend oldest first, so the same money never covers two; null is a late one with no money read. */
const getPassedStandings = ({
  today,
  billCover,
  payments,
  freeToSpendCents,
}: BillFillFacts) =>
  Object.entries(payments)
    .flatMap(([billId, list]) =>
      list
        .filter((payment) => payment.paid === null && payment.payOn < today)
        .map((payment) => ({ billId, payment })),
    )
    .sort(
      (a, b) =>
        a.payment.dueOn - b.payment.dueOn || a.billId.localeCompare(b.billId),
    )
    .reduce<{
      claimed: Record<string, Cents>;
      freeCents: Cents;
      standings: Record<string, PaymentStanding | null>;
    }>(
      (acc, { billId, payment }) => {
        const claimedCents = acc.claimed[billId] ?? 0;
        const unclaimedCents = Math.max(0, payment.heldNowCents - claimedCents);
        const isLate = payment.dueOn < today;
        const heldCents = isLate
          ? unclaimedCents
          : Math.max(payment.fundedCents, unclaimedCents);
        const partsCents = isLate
          ? 0
          : payment.parts.reduce((sum, part) => sum + part.cents, 0);
        const gapCents = Math.max(
          0,
          payment.totalCents - heldCents - partsCents,
        );
        const coveredCents = isLate
          ? Math.min(gapCents, acc.freeCents)
          : Math.min(
              gapCents,
              getCoverEntry(billCover, billId, payment.dueOn)?.coveredCents ??
                0,
            );
        const held = withHeld(payment, heldCents);
        const standing = {
          payment: isLate ? { ...held, parts: [] } : held,
          cover: { coveredCents, shortCents: gapCents - coveredCents },
        };
        return {
          claimed: {
            ...acc.claimed,
            [billId]:
              claimedCents + Math.min(payment.totalCents, unclaimedCents),
          },
          freeCents: acc.freeCents - (isLate ? coveredCents : 0),
          standings: {
            ...acc.standings,
            [toStandingKey(billId, payment.dueOn)]:
              isLate && freeToSpendCents === null ? null : standing,
          },
        };
      },
      {
        claimed: {},
        freeCents: Math.max(0, freeToSpendCents ?? 0),
        standings: {},
      },
    ).standings;

/** A payment as it stands today and what Free to Spend does for it. The pays and the cover count money up to the pay-on day only, so past it what is held now is read instead. Null when no figure can be given. */
export const getPaymentStanding = (
  billId: string,
  payment: BillPayment,
  facts: BillFillFacts,
): PaymentStanding | null => {
  const planned = {
    payment,
    cover: getCoverEntry(facts.billCover, billId, payment.dueOn),
  };
  if (payment.paid !== null || payment.payOn >= facts.today) return planned;
  const passed = getPassedStandings(facts);
  const key = toStandingKey(billId, payment.dueOn);
  return Object.hasOwn(passed, key) ? passed[key] : planned;
};

/** One bill's payment filled from what the plan knows now, the figures every row and sheet about it reads. */
export const getPaymentFill = (
  billId: string,
  payment: BillPayment,
  facts: BillFillFacts,
) => {
  const standing = getPaymentStanding(billId, payment, facts);
  return standing === null
    ? null
    : getBillFill(
        standing.payment,
        standing.cover,
        facts.today,
        facts.lookahead === null
          ? null
          : Object.fromEntries(
              facts.lookahead.steps.map((step) => [
                step.dayKey,
                step.lines
                  .filter((line) => line.itemId === billId)
                  .reduce((sum, line) => sum + line.cents, 0),
              ]),
            ),
      );
};

/** What a payment is short once every pay and Free to Spend have done what they can. */
export const getFillShortCents = (fill: BillFill | null): Cents =>
  fill ? fill.summary.shortCents || fill.summary.behindCents : 0;

/** What a payment is short, the one figure every surface shows. */
export const getPaymentShortCents = (
  billId: string,
  payment: BillPayment,
  facts: BillFillFacts,
): Cents => getFillShortCents(getPaymentFill(billId, payment, facts));
