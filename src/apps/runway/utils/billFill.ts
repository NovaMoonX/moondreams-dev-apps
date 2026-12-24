import { DAY_MS } from '@apps/runway/engine/dates';
import { START_DAY_KEY } from '@apps/runway/engine/engineConstants';
import { getHeldFor } from '@apps/runway/engine/autoPayWrite';
import type { BillPayment } from '@apps/runway/engine/demands';
import { getCoveredCents, type BillCover } from '@apps/runway/engine/billCover';
import { ITEM_SHEET_R2_WORDS } from '@apps/runway/constants';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatList } from '@/utils/formatUtils';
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

interface PaidSide {
  payments: Readonly<Record<string, readonly BillPayment[]>>;
  freeCents: Cents;
  cover: Pick<BillCover, 'payments'> | null;
}

/** What marking payments paid does, read from the figures without and with the marks. */
export const getPaidEffect = (input: {
  marks: readonly {
    billId: string;
    payment: BillPayment;
    amountCents: Cents;
  }[];
  before: PaidSide;
  after: PaidSide;
}) => {
  const { marks, before, after } = input;
  // Spare above a payment's own amount is not money it loses.
  const toCovered = (entry: BillPayment) =>
    Math.min(entry.fundedCents, entry.totalCents);
  const others = [...new Set(marks.map((mark) => mark.billId))].flatMap(
    (billId) => {
      const marked = marks
        .filter((mark) => mark.billId === billId)
        .map((mark) => mark.payment.dueOn);
      return (before.payments[billId] ?? []).flatMap((entry) => {
        if (entry.paid !== null || marked.includes(entry.dueOn)) return [];
        const next = after.payments[billId]?.find(
          (later) => later.dueOn === entry.dueOn,
        );
        if (!next) return [];
        const isPassedOver = marked.some((dueOn) => dueOn > entry.dueOn);
        return [
          {
            billId,
            dueOn: entry.dueOn,
            lostCents: toCovered(entry) - toCovered(next),
            isUnheld:
              isPassedOver &&
              toCovered(next) +
                getCoveredCents(after.cover, billId, entry.dueOn) ===
                0,
          },
        ];
      });
    },
  );
  return {
    fromFreeCents: marks.reduce(
      (sum, { billId, payment, amountCents }) =>
        sum +
        Math.max(
          0,
          amountCents -
            getHeldFor(payment, amountCents) -
            getCoveredCents(before.cover, billId, payment.dueOn),
        ),
      0,
    ),
    freeChangeCents: after.freeCents - before.freeCents,
    uses: others.flatMap(({ billId, dueOn, lostCents }) =>
      lostCents > 0 ? [{ billId, cents: lostCents, dueOn }] : [],
    ),
    unheld: others.flatMap(({ billId, dueOn, isUnheld }) =>
      isUnheld ? [{ billId, dueOn }] : [],
    ),
  };
};

export type PaidEffect = ReturnType<typeof getPaidEffect>;

/** A mark's effect in at most two sentences without their stops: where the money comes from, then what else changes. */
export const describePaidEffect = (
  effect: PaidEffect,
  money: (cents: Cents) => string,
  { isDone, isFreeSaid }: { isDone: boolean; isFreeSaid: boolean },
  nameOf: ((billId: string) => string) | null = null,
): string[] => {
  const { fromFreeCents, freeChangeCents, uses, unheld } = effect;
  const words = ITEM_SHEET_R2_WORDS;
  const getDueText = ({
    billId,
    dueOn,
  }: {
    billId: string;
    dueOn: DateOnly;
  }) =>
    nameOf
      ? `${nameOf(billId)}’s ${formatDateOrdinalUTC(dueOn)}`
      : formatDateOrdinalUTC(dueOn);
  // A mark that frees more than it takes from Free to Spend has no money of its own to name there.
  const freeSaidCents = isFreeSaid && freeChangeCents < 0 ? fromFreeCents : 0;
  const sources = [
    ...uses.map((use) => ({ cents: use.cents, use })),
    ...(freeSaidCents > 0 ? [{ cents: freeSaidCents, use: null }] : []),
  ];
  const getSourceText = () => {
    if (sources.length === 0) return null;
    const largest = [...sources].sort((a, b) => b.cents - a.cents).slice(0, 2);
    const named =
      sources.length > 2
        ? sources.filter((source) => largest.includes(source))
        : sources;
    const rest = sources.filter((source) => !named.includes(source));
    const restCents = rest.reduce((sum, source) => sum + source.cents, 0);
    const restText =
      rest.length === 0
        ? []
        : [
            (rest.every((source) => source.use)
              ? words.otherPayments
              : words.otherPlaces)(money(restCents)),
          ];
    if (named.length === 1 && named[0].use === null)
      return (isDone ? words.cameFromFree : words.comesFromFree)(
        money(named[0].cents),
      );
    const texts = named.map(({ cents, use }, index) => {
      if (use === null) return words.paidFromFreeText(money(cents));
      if (!isDone) return words.setAsideSource(money(cents), getDueText(use));
      return (index === 0 ? words.cameFromSetAside : words.fromSetAside)(
        money(cents),
        getDueText(use),
      );
    });
    const all = [...texts, ...restText];
    if (isDone) return all.join(', ');
    return words.uses(formatList(all));
  };
  const getNetText = () => {
    if (freeChangeCents === -fromFreeCents) return null;
    if (freeChangeCents === 0) return null;
    if (freeChangeCents > 0) return words.freeUpText(money(freeChangeCents));
    const getText =
      freeSaidCents > 0 ? words.freeDownInAllText : words.freeDownText;
    return getText(money(-freeChangeCents));
  };
  const rest = [
    unheld.length > 0
      ? words.unheldText(
          formatList(unheld.map(getDueText)),
          unheld.length === 1,
        )
      : null,
    getNetText(),
  ]
    .filter((text): text is string => text !== null)
    .join(', and ');
  return [getSourceText(), rest || null].filter(
    (line): line is string => line !== null,
  );
};
