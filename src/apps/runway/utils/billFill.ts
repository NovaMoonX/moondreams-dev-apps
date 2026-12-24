import { DAY_MS, startOfUtcDay } from '@apps/runway/engine/dates';
import { START_DAY_KEY } from '@apps/runway/engine/engineConstants';
import {
  computeBillCover,
  type BillCover,
  type BillCoverBill,
} from '@apps/runway/engine/billCover';
import { getHeldFor } from '@apps/runway/engine/autoPayWrite';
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
  /** False until the ledger is read, while the payments here know nothing of what was paid. */
  isReady: boolean;
  today: DateOnly;
  billCover: Pick<BillCover, 'payments'> | null;
  /** Null until the plan has looked ahead; the pays then count at their planned shares. */
  lookahead: Pick<Lookahead, 'steps'> | null;
  /** Every bill's payments, so they share one pool per bill and one Free to Spend. */
  payments: Readonly<Record<string, readonly BillPayment[]>>;
  /** What Mark paid would draw on; null while no money has been read, which counts as none. */
  freeToSpendCents: Cents | null;
  heldByBill: Readonly<Record<string, Cents>>;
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

/** What a bill holds, given to its unpaid payments oldest first, with what each is then missing. */
const shareHeld = (
  billId: string,
  list: readonly BillPayment[],
  { today, billCover, heldByBill, sinceByBill }: BillFillFacts,
) =>
  list
    .filter(
      (payment) =>
        payment.paid === null && payment.dueOn >= (sinceByBill[billId] ?? 0),
    )
    .sort((a, b) => a.dueOn - b.dueOn)
    .reduce<{ left: Cents; shares: HeldShare[] }>(
      (acc, payment) => {
        const heldCents = Math.min(payment.totalCents, acc.left);
        const isDue = payment.dueOn <= today;
        const isLate = payment.dueOn < today;
        // Only the next one: the pays still ahead refill the later ones once the older is paid.
        const isNext = !isDue && acc.shares.every((share) => share.isDue);
        const claimedCents = isNext
          ? Math.max(
              0,
              Math.min(payment.fundedCents, payment.totalCents) - heldCents,
            )
          : 0;
        const partsCents = isLate
          ? 0
          : payment.parts.reduce((sum, part) => sum + part.cents, 0);
        // Past the days worked out, later pays are unknown: only what another payment took is missing.
        const gapCents =
          !isDue && payment.isBeyondHorizon === true
            ? claimedCents
            : Math.max(0, payment.totalCents - heldCents - partsCents);
        return {
          left: acc.left - heldCents,
          shares: [
            ...acc.shares,
            {
              billId,
              payment,
              isDue,
              isLate,
              claimedCents,
              heldCents,
              gapCents,
              entry: isLate
                ? null
                : getCoverEntry(billCover, billId, payment.dueOn),
            },
          ],
        };
      },
      { left: Math.max(0, heldByBill[billId] ?? 0), shares: [] },
    ).shares;

interface HeldShare {
  billId: string;
  payment: BillPayment;
  isDue: boolean;
  isLate: boolean;
  heldCents: Cents;
  /** What the pays counted toward it that an older payment has taken. */
  claimedCents: Cents;
  gapCents: Cents;
  entry: ReturnType<typeof getCoverEntry>;
}

/** All of Free to Spend, the cover's included: payments due by today first, a bill at a time from the one waiting longest, then what the cover holds for later ones, then what a later payment lost to an older one. */
const shareFree = (
  shares: readonly HeldShare[],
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
    ...[...later]
      .sort(
        (a, b) =>
          a.payment.dueOn - b.payment.dueOn || a.billId.localeCompare(b.billId),
      )
      .map((share) => ({ share, limitCents: share.claimedCents })),
  ];
  const walked = wants.reduce<{ left: Cents; covered: Map<HeldShare, Cents> }>(
    (acc, { share, limitCents }) => {
      const soFarCents = acc.covered.get(share) ?? 0;
      const takenCents = Math.min(
        acc.left,
        limitCents,
        share.gapCents - soFarCents,
      );
      acc.covered.set(share, soFarCents + takenCents);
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

/** Not yet due, and an older payment has some of what was meant for it. */
const hasLost = (share: HeldShare, coveredCents: Cents) =>
  !share.isDue &&
  (share.claimedCents > 0 ||
    coveredCents < Math.min(share.gapCents, share.entry?.coveredCents ?? 0));

const toStanding = (share: HeldShare, coveredCents: Cents): PaymentStanding => {
  const held = withHeld(share.payment, share.heldCents);
  const hasCover =
    share.isDue || share.entry !== null || share.claimedCents > 0;
  return {
    payment: share.isLate ? { ...held, parts: [] } : held,
    cover: hasCover
      ? { coveredCents, shortCents: share.gapCents - coveredCents }
      : null,
  };
};

const readStandings = (facts: BillFillFacts) => {
  const shares = Object.entries(facts.payments).flatMap(([billId, list]) =>
    shareHeld(billId, list, facts),
  );
  const free = shareFree(shares, facts);
  return {
    standings: new Map(
      shares.map((share) => [
        toStandingKey(share.billId, share.payment.dueOn),
        toStanding(share, free.covered.get(share) ?? 0),
      ]),
    ),
    claimed: shares
      .filter((share) => hasLost(share, free.covered.get(share) ?? 0))
      .map(({ billId, payment }) => ({ billId, dueOn: payment.dueOn })),
    freeDrawnCents: free.drawnCents,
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

/** A payment as it stands on what its bill holds now and what Free to Spend does for it; a paid one, or one from before the bill counts, is as planned. */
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

/** Payments not yet due that an older one has taken money from. */
export const getClaimedPayments = (facts: BillFillFacts) =>
  getStandings(facts).claimed;

/** The Free to Spend the shortfalls already count on, so nothing else is offered it. */
export const getFreeDrawnCents = (facts: BillFillFacts): Cents =>
  getStandings(facts).freeDrawnCents;

/** What marking a payment paid does: the drop it makes in Free to Spend, once the cover stops reserving for that payment, and what it takes of the money set aside for the bill's next one. */
export const getPaidEffect = (input: {
  today: DateOnly;
  billId: string;
  payment: BillPayment;
  amountCents: Cents;
  bills: readonly BillCoverBill[];
  payments: Readonly<Record<string, readonly BillPayment[]>>;
  nextPayOn: DateOnly | null;
  /** Free to Spend as shown, the cover already taken out; null before any money has been read. */
  freeToSpendCents: Cents | null;
  billCover: Pick<BillCover, 'payments'>;
}) => {
  const { billId, payment, amountCents, freeToSpendCents } = input;
  const heldCents = getHeldFor(payment, amountCents);
  const takenCents = amountCents - heldCents;
  const next =
    (input.payments[billId] ?? [])
      .filter((later) => later.paid === null && later.dueOn > payment.dueOn)
      .sort((a, b) => a.dueOn - b.dueOn)[0] ?? null;
  const fromNextCents = Math.max(
    0,
    Math.min(next?.fundedCents ?? 0, heldCents - payment.fundedCents),
  );
  const uses =
    next !== null && fromNextCents > 0
      ? { cents: fromNextCents, dueOn: next.dueOn }
      : null;
  if (freeToSpendCents === null) return { fromFreeCents: takenCents, uses };
  const sumCovered = (entries: BillCover['payments']) =>
    entries.reduce((sum, entry) => sum + entry.coveredCents, 0);
  const coveredCents = sumCovered(input.billCover.payments);
  const after = computeBillCover({
    today: input.today,
    bills: input.bills,
    payments: {
      ...input.payments,
      [billId]: (input.payments[billId] ?? []).filter(
        (entry) => entry.dueOn !== payment.dueOn,
      ),
    },
    nextPayOn: input.nextPayOn,
    freeToSpendCents: freeToSpendCents + coveredCents - takenCents,
  });
  return {
    fromFreeCents: Math.max(
      0,
      takenCents - coveredCents + sumCovered(after.payments),
    ),
    uses,
  };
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
