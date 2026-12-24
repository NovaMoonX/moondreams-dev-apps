import { addUtcDays, DAY_MS, startOfUtcDay } from '@apps/runway/engine/dates';
import {
  CLOSING_SETTLE_DAYS,
  START_DAY_KEY,
} from '@apps/runway/engine/engineConstants';
import {
  isSelfPaying,
  type SelfPayingFacts,
} from '@apps/runway/engine/autoPay';
import { getHeldFor } from '@apps/runway/engine/autoPayWrite';
import type { BillPayment } from '@apps/runway/engine/demands';
import { getCoveredCents, type BillCover } from '@apps/runway/engine/billCover';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import { ITEM_SHEET_R2_WORDS } from '@apps/runway/constants';
import { formatDateOrdinalUTC, formatList } from '@/utils/formatUtils';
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
  /** False until the ledger is read, while the payments here know nothing of what was paid. */
  isReady: boolean;
  today: DateOnly;
  billCover: Pick<BillCover, 'payments'> | null;
  /** Null until the plan has looked ahead; the pays then count at their planned shares. */
  lookahead: Pick<Lookahead, 'steps'> | null;
  /** Every bill's payments, so they share one Free to Spend. */
  payments: Readonly<Record<string, readonly BillPayment[]>>;
  /** What Mark paid would draw on; null while no money has been read, which counts as none. */
  freeToSpendCents: Cents | null;
  /** The day each bill's payments count from; an earlier one never marked paid takes nothing. */
  sinceByBill: Readonly<Record<string, DateOnly>>;
}

export interface PaymentStanding {
  payment: BillPayment;
  cover: { coveredCents: Cents; shortCents: Cents } | null;
}

export const getBillSince = (
  createdAt: number,
  startDate: DateOnly | null,
  recentFrom: DateOnly | null,
): DateOnly =>
  Math.max(startOfUtcDay(createdAt), startDate ?? 0, recentFrom ?? 0);

const toStandingKey = (billId: string, dueOn: DateOnly) => `${billId}_${dueOn}`;

const getCoverEntry = (
  billCover: BillFillFacts['billCover'],
  billId: string,
  dueOn: DateOnly,
) =>
  billCover?.payments.find(
    (entry) => entry.billId === billId && entry.dueOn === dueOn,
  ) ?? null;

interface GapShare {
  billId: string;
  payment: BillPayment;
  isDue: boolean;
  isLate: boolean;
  gapCents: Cents;
  entry: ReturnType<typeof getCoverEntry>;
}

/** What each unpaid payment is missing once its own money and the pays still ahead are counted. */
const readGaps = (
  billId: string,
  list: readonly BillPayment[],
  { today, billCover, sinceByBill }: BillFillFacts,
): GapShare[] =>
  list
    .filter(
      (payment) =>
        payment.paid === null && payment.dueOn >= (sinceByBill[billId] ?? 0),
    )
    .map((payment) => {
      const isDue = payment.dueOn <= today;
      const isLate = payment.dueOn < today;
      const partsCents = isLate
        ? 0
        : payment.parts.reduce((sum, part) => sum + part.cents, 0);
      // Past the days worked out, later pays are unknown, so nothing is missing yet.
      const gapCents =
        !isDue && payment.isBeyondHorizon === true
          ? 0
          : Math.max(0, payment.totalCents - payment.fundedCents - partsCents);
      return {
        billId,
        payment,
        isDue,
        isLate,
        gapCents,
        entry: isLate ? null : getCoverEntry(billCover, billId, payment.dueOn),
      };
    });

/** All of Free to Spend, the cover's included: payments due by today first, a bill at a time from the one waiting longest, then what the cover holds for later ones. */
const shareFree = (
  shares: readonly GapShare[],
  { billCover, freeToSpendCents }: BillFillFacts,
) => {
  const coverList = billCover?.payments ?? [];
  const reservedCents = coverList.reduce(
    (sum, entry) => sum + entry.coveredCents,
    0,
  );
  const due = shares.filter((share) => share.isDue);
  const later = shares.filter((share) => !share.isDue);
  const firstDueOn = (billId: string) =>
    Math.min(
      ...due
        .filter((share) => share.billId === billId)
        .map((share) => share.payment.dueOn),
    );
  const wants = [
    ...[...due]
      .sort(
        (a, b) =>
          firstDueOn(a.billId) - firstDueOn(b.billId) ||
          a.billId.localeCompare(b.billId) ||
          a.payment.dueOn - b.payment.dueOn,
      )
      .map((share) => ({ share, limitCents: share.gapCents })),
    ...coverList.flatMap((entry) =>
      later
        .filter(
          (share) =>
            share.billId === entry.billId &&
            share.payment.dueOn === entry.dueOn,
        )
        .map((share) => ({ share, limitCents: entry.coveredCents })),
    ),
  ];
  const walked = wants.reduce<{ left: Cents; covered: Map<GapShare, Cents> }>(
    (acc, { share, limitCents }) => {
      const takenCents = Math.min(acc.left, limitCents, share.gapCents);
      acc.covered.set(share, takenCents);
      return { left: acc.left - takenCents, covered: acc.covered };
    },
    {
      left: Math.max(0, (freeToSpendCents ?? 0) + reservedCents),
      covered: new Map(),
    },
  );
  const takenCents = [...walked.covered.values()].reduce(
    (sum, cents) => sum + cents,
    0,
  );
  return {
    covered: walked.covered,
    drawnCents: Math.max(0, takenCents - reservedCents),
  };
};

const getDrawnByBill = (
  covered: ReadonlyMap<GapShare, Cents>,
  billCover: BillFillFacts['billCover'],
) => {
  const taken = [...covered].reduce<Record<string, Cents>>(
    (sums, [{ billId }, cents]) => ({
      ...sums,
      [billId]: (sums[billId] ?? 0) + cents,
    }),
    {},
  );
  return Object.entries(taken).flatMap(([billId, cents]) => {
    const drawnCents =
      cents -
      (billCover?.payments ?? [])
        .filter((entry) => entry.billId === billId)
        .reduce((sum, entry) => sum + entry.coveredCents, 0);
    return drawnCents > 0 ? [{ billId, cents: drawnCents }] : [];
  });
};

const toStanding = (share: GapShare, coveredCents: Cents): PaymentStanding => ({
  payment: share.isLate ? { ...share.payment, parts: [] } : share.payment,
  cover:
    share.isDue || share.entry !== null
      ? { coveredCents, shortCents: share.gapCents - coveredCents }
      : null,
});

const readStandings = (facts: BillFillFacts) => {
  const shares = Object.entries(facts.payments).flatMap(([billId, list]) =>
    readGaps(billId, list, facts),
  );
  const free = shareFree(shares, facts);
  return {
    standings: new Map(
      shares.map((share) => [
        toStandingKey(share.billId, share.payment.dueOn),
        toStanding(share, free.covered.get(share) ?? 0),
      ]),
    ),
    freeDrawnCents: free.drawnCents,
    drawnByBill: getDrawnByBill(free.covered, facts.billCover),
  };
};

const standingsCache = new WeakMap<
  BillFillFacts,
  ReturnType<typeof readStandings>
>();

const getStandings = (facts: BillFillFacts) => {
  const cached = standingsCache.get(facts);
  if (cached) return cached;
  const result = readStandings(facts);
  standingsCache.set(facts, result);
  return result;
};

/** A payment as it stands on what is set aside for it and what Free to Spend does for it; a paid one, or one from before the bill counts, is as planned. */
export const getPaymentStanding = (
  billId: string,
  payment: BillPayment,
  facts: BillFillFacts,
): PaymentStanding =>
  (payment.paid === null
    ? getStandings(facts).standings.get(toStandingKey(billId, payment.dueOn))
    : undefined) ?? {
    payment,
    cover: getCoverEntry(facts.billCover, billId, payment.dueOn),
  };

/** The Free to Spend the shortfalls already count on, so nothing else is offered it. */
export const getFreeDrawnCents = (facts: BillFillFacts): Cents =>
  getStandings(facts).freeDrawnCents;

/** The bills the shortfalls count on Free to Spend for, beyond what it already holds for them. */
export const getFreeDrawnShares = (facts: BillFillFacts) =>
  facts.isReady ? getStandings(facts).drawnByBill : [];

/** `getFreeDrawnShares` for what is said to the person. A bill that pays itself has no row to act on: at Link its charge may still be on the way, at Track it is marked on the day and dropped. */
export const getAskedDrawnShares = (
  facts: BillFillFacts,
  selfPaying: Readonly<Record<string, SelfPayingFacts | undefined>>,
) =>
  getFreeDrawnShares(facts).flatMap((share) => {
    const bill = selfPaying[share.billId];
    const isSelfPaid =
      bill !== undefined &&
      !(facts.payments[share.billId] ?? []).some(
        (payment) =>
          payment.paid === null &&
          payment.dueOn <= facts.today &&
          !isSelfPaying(bill, payment.dueOn, facts.today),
      );
    return isSelfPaid && !bill.isAtLink ? [] : [{ ...share, isSelfPaid }];
  });

/** The payments Free to Spend holds money for that stay short, each with what it is short everywhere it is said. */
export const getCoverShorts = (facts: BillFillFacts) =>
  (facts.billCover?.payments ?? []).flatMap((entry) => {
    const payment = facts.payments[entry.billId]?.find(
      ({ dueOn }) => dueOn === entry.dueOn,
    );
    const shortCents = payment
      ? getPaymentShortCents(entry.billId, payment, facts)
      : entry.shortCents;
    return shortCents > 0 ? [{ ...entry, shortCents }] : [];
  });

/** The bills due now that leave a later payment shorter than what is held for it would have. Empty for any other shortfall. */
export const getPaidFirstIds = (
  billId: string,
  dueOn: DateOnly,
  facts: BillFillFacts,
): string[] => {
  const payment = facts.payments[billId]?.find(
    (entry) => entry.dueOn === dueOn,
  );
  if (!payment || dueOn <= facts.today) return [];
  const short = getPaymentStanding(billId, payment, facts).cover?.shortCents;
  const held = getCoverEntry(facts.billCover, billId, dueOn)?.shortCents ?? 0;
  if ((short ?? 0) <= held) return [];
  return Object.entries(facts.payments)
    .filter(([id, list]) =>
      list.some(
        (entry) =>
          entry.paid === null &&
          entry.dueOn <= facts.today &&
          (getPaymentStanding(id, entry, facts).cover?.coveredCents ?? 0) > 0,
      ),
    )
    .map(([id]) => id);
};

/** The oldest late payment of a bill still unpaid, the one any Mark paid for the bill takes first. */
export const getOldestLate = (
  billId: string,
  { today, payments, sinceByBill }: BillFillFacts,
): BillPayment | null =>
  (payments[billId] ?? [])
    .filter(
      (payment) =>
        payment.paid === null &&
        payment.dueOn < today &&
        payment.dueOn >= (sinceByBill[billId] ?? 0),
    )
    .sort((a, b) => a.dueOn - b.dueOn)[0] ?? null;

/** Which payment a bill's sheet shows, and the other one it offers to mark: the later one it was opened on, or a late one passed over by a paid one. */
export const getLateChoice = (
  opened: BillPayment | null,
  oldestLate: BillPayment | null,
) => {
  const shown = {
    dueOn: opened?.dueOn ?? null,
    insteadDueOn: null,
    passedDueOn: null,
  };
  if (oldestLate === null) return shown;
  if (opened !== null && oldestLate.dueOn >= opened.dueOn) return shown;
  if (opened !== null && opened.paid !== null)
    return { ...shown, passedDueOn: oldestLate.dueOn };
  return {
    dueOn: oldestLate.dueOn,
    insteadDueOn: opened?.dueOn ?? null,
    passedDueOn: null,
  };
};

/** Whether marking several at once would skip past a late payment of the bill that isn't among them. */
export const isLeftForOlder = (
  billId: string,
  dueOn: DateOnly,
  batch: ReadonlySet<DateOnly>,
  { today, payments, sinceByBill }: BillFillFacts,
) =>
  (payments[billId] ?? []).some(
    (older) =>
      older.paid === null &&
      older.dueOn < dueOn &&
      older.dueOn < today &&
      older.dueOn >= (sinceByBill[billId] ?? 0) &&
      !batch.has(older.dueOn),
  );

/** A payment left unpaid while a later one of the same bill was marked paid. */
export const isPassedOver = (
  payment: BillPayment,
  list: readonly BillPayment[],
) =>
  payment.paid === null &&
  list.some((later) => later.paid !== null && later.dueOn > payment.dueOn);

/** Whether money moved in today can reach a payment: never a late one a later one was paid past, or one past the settling days. */
export const isFundable = (
  payment: BillPayment,
  list: readonly BillPayment[],
  today: DateOnly,
) =>
  payment.paid === null &&
  (payment.dueOn >= today ||
    (!isPassedOver(payment, list) &&
      payment.dueOn >= addUtcDays(today, -CLOSING_SETTLE_DAYS)));

const draftedByLookahead = new WeakMap<
  NonNullable<BillFillFacts['lookahead']>['steps'],
  Map<string, Record<string, Cents>>
>();

// Each step's lines are totalled once per look-ahead: every payment of every bill asks.
const getDrafted = (
  steps: NonNullable<BillFillFacts['lookahead']>['steps'],
  billId: string,
) => {
  const byBill = draftedByLookahead.get(steps) ?? new Map();
  draftedByLookahead.set(steps, byBill);
  const found = byBill.get(billId);
  if (found) return found;
  const totals = Object.fromEntries(
    steps.map((step) => [
      step.dayKey,
      step.lines
        .filter((line) => line.itemId === billId)
        .reduce((sum, line) => sum + line.cents, 0),
    ]),
  );
  byBill.set(billId, totals);
  return totals;
};

/** One bill's payment filled from what the plan knows now, the figures every row and sheet about it reads. */
export const getPaymentFill = (
  billId: string,
  payment: BillPayment,
  facts: BillFillFacts,
) => {
  if (!facts.isReady) return null;
  const standing = getPaymentStanding(billId, payment, facts);
  return getBillFill(
    standing.payment,
    standing.cover,
    facts.today,
    facts.lookahead === null ? null : getDrafted(facts.lookahead.steps, billId),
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

/**
 * The soonest payment still to come that won't be whole by its due day, counting every pay before
 * it; null when each one will. One past the days the plan has worked out is short only by what
 * the pays already worked out gave less than planned.
 */
export const getBillShort = (
  billId: string,
  facts: BillFillFacts,
  isSkipped: (dueOn: DateOnly) => boolean = () => false,
) => {
  if (!facts.isReady) return null;
  const upcoming = (facts.payments[billId] ?? [])
    .filter((payment) => payment.dueOn >= facts.today)
    .sort((a, b) => a.dueOn - b.dueOn);
  const getCents = (payment: BillPayment) =>
    getPaymentShortCents(billId, payment, facts);
  const short = upcoming.find(
    (payment) => !isSkipped(payment.dueOn) && getCents(payment) > 0,
  );
  return short
    ? {
        dueOn: short.dueOn,
        cents: getCents(short),
      }
    : null;
};

interface PaidSide {
  payments: Readonly<Record<string, readonly BillPayment[]>>;
  /** Null where there is no Free to Spend to speak of, so nothing is said of it. */
  freeCents: Cents | null;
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
  const getFree = () => {
    if (before.freeCents === null || after.freeCents === null)
      return { fromFreeCents: 0, freeChangeCents: 0, freeAfterCents: 0 };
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
      freeAfterCents: after.freeCents,
    };
  };
  return {
    ...getFree(),
    uses: others.flatMap(({ billId, dueOn, lostCents }) =>
      lostCents > 0 ? [{ billId, cents: lostCents, dueOn }] : [],
    ),
    unheld: others.flatMap(({ billId, dueOn, isUnheld }) =>
      isUnheld ? [{ billId, dueOn }] : [],
    ),
  };
};

export type PaidEffect = ReturnType<typeof getPaidEffect>;

type PaidUse = PaidEffect['uses'][number];

const getDueText = (
  { billId, dueOn }: Pick<PaidUse, 'billId' | 'dueOn'>,
  nameOf: ((billId: string) => string) | null,
) =>
  nameOf
    ? `${nameOf(billId)}’s ${formatDateOrdinalUTC(dueOn)}`
    : formatDateOrdinalUTC(dueOn);

/** The payments and Free to Spend a mark takes from, the two largest named when there are more and the rest added up. */
const getPaidSources = (
  { fromFreeCents, freeChangeCents, uses }: PaidEffect,
  money: (cents: Cents) => string,
) => {
  // A mark that frees more than it takes from Free to Spend has no money of its own to name there.
  const freeCents = freeChangeCents < 0 ? fromFreeCents : 0;
  const sources = [
    ...uses.map((use) => ({ cents: use.cents, use })),
    ...(freeCents > 0 ? [{ cents: freeCents, use: null }] : []),
  ];
  const largest = [...sources].sort((a, b) => b.cents - a.cents).slice(0, 2);
  const named =
    sources.length > 2
      ? sources.filter((source) => largest.includes(source))
      : sources;
  const rest = sources.filter((source) => !named.includes(source));
  const restCents = rest.reduce((sum, source) => sum + source.cents, 0);
  const getRestText = rest.every((source) => source.use)
    ? ITEM_SHEET_R2_WORDS.otherPayments
    : ITEM_SHEET_R2_WORDS.otherPlaces;
  return {
    named,
    restText: rest.length === 0 ? [] : [getRestText(money(restCents))],
    freeCents,
  };
};

/** Each source of a mark as its own few words, such as "$400 from Jan 20th"; empty when it takes nothing from anywhere else. */
export const describePaidSources = (
  effect: PaidEffect,
  money: (cents: Cents) => string,
  nameOf: ((billId: string) => string) | null = null,
): string[] => {
  const { named, restText } = getPaidSources(effect, money);
  const words = ITEM_SHEET_R2_WORDS;
  return [
    ...named.map(({ cents, use }) =>
      use === null
        ? words.paidFromFreeText(money(cents))
        : words.fromDate(money(cents), getDueText(use, nameOf)),
    ),
    ...restText,
  ];
};

/** Never true while amounts are hidden, which must not give away that Free to Spend runs over. */
export const isLeftOver = (
  { freeChangeCents, freeAfterCents }: PaidEffect,
  isHidden: boolean,
) => !isHidden && freeChangeCents < 0 && freeAfterCents < 0;

export const getLeftOverText = (
  text: string,
  { freeAfterCents }: PaidEffect,
  money: (cents: Cents) => string,
) =>
  ITEM_SHEET_R2_WORDS.leavingOver(
    text,
    money(-freeAfterCents),
    text.endsWith('Free to Spend'),
  );

/** A mark's effect in at most two sentences without their stops: where the money comes from, then what else changes. */
export const describePaidEffect = (
  effect: PaidEffect,
  money: (cents: Cents) => string,
  { isDone, isHidden }: { isDone: boolean; isHidden: boolean },
  nameOf: ((billId: string) => string) | null = null,
): string[] => {
  const { fromFreeCents, freeChangeCents, unheld } = effect;
  const words = ITEM_SHEET_R2_WORDS;
  const { named, restText, freeCents } = getPaidSources(effect, money);
  const getSourceText = () => {
    if (isDone)
      return describePaidSources(effect, money, nameOf).join(', ') || null;
    if (named.length === 0) return null;
    if (named.length === 1 && named[0].use === null)
      return words.comesFromFree(money(named[0].cents));
    const texts = named.map(({ cents, use }) => {
      if (use === null) return words.paidFromFreeText(money(cents));
      const date = getDueText(use, nameOf);
      // A date that carries its year reads badly with an ’s on it.
      return date.includes(',')
        ? words.fromDate(money(cents), date)
        : words.datesShare(date, money(cents));
    });
    return words.takes(formatList([...texts, ...restText]));
  };
  const getNetText = () => {
    if (freeChangeCents === -fromFreeCents) return null;
    if (freeChangeCents === 0) return null;
    if (freeChangeCents > 0) return words.freeUpText(money(freeChangeCents));
    const getText =
      freeCents > 0 ? words.freeDownInAllText : words.freeDownText;
    return getText(money(-freeChangeCents));
  };
  const netText = getNetText();
  const addOver = (text: string | null) =>
    text !== null && isLeftOver(effect, isHidden)
      ? getLeftOverText(text, effect, money)
      : text;
  const unheldText =
    unheld.length > 0
      ? words.unheldText(
          formatList(unheld.map((entry) => getDueText(entry, nameOf))),
          unheld.length === 1,
        )
      : null;
  const others = [unheldText, addOver(netText)]
    .filter((text): text is string => text !== null)
    .join(', and ');
  const sourceText = getSourceText();
  return [
    netText === null ? addOver(sourceText) : sourceText,
    others || null,
  ].filter((line): line is string => line !== null);
};
