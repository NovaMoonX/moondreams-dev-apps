import {
  isSelfPaying,
  type SelfPayingFacts,
} from '@apps/runway/engine/autoPay';
import { getCoveredCents } from '@apps/runway/engine/billCover';
import { HORIZON_WORDS } from '@apps/runway/constants';
import type { BillPayment } from '@apps/runway/engine/demands';
import { DAY_MS, todayAsUtcDate } from '@apps/runway/engine/dates';
import { getLineTitle } from '@apps/runway/engine/differences';
import type { CostPayment } from '@apps/runway/engine/horizon';
import {
  getOldestLate,
  getPaymentShortCents,
  getPaymentStanding,
  type BillFillFacts,
} from '@apps/runway/utils/billFill';
import type {
  DateOnly,
  HorizonCost,
  HorizonSealed,
  PaydayProgress,
  Priority,
  RecordLine,
  Cents,
} from '@apps/runway/types';

export const PAYDAY_DONE_STEP = 4;
const KEPT_DAYS = 60;
const RESUME_DAYS = 14;
const SOON_DAYS = 7;

/** Each income day's step reached, never moved back; entries untouched for 60 days are dropped. */
export function withPaydayStep(
  progress: readonly PaydayProgress[],
  dayKeys: readonly string[],
  step: number,
  now: number,
): PaydayProgress[] {
  const kept = progress.filter(
    (entry) => entry.updatedAt > now - KEPT_DAYS * DAY_MS,
  );
  const changed = dayKeys.map((dayKey) => ({
    dayKey,
    step: Math.max(
      step,
      kept.find((entry) => entry.dayKey === dayKey)?.step ?? 0,
    ),
    updatedAt: now,
  }));
  return [
    ...kept.filter((entry) => !dayKeys.includes(entry.dayKey)),
    ...changed,
  ];
}

/** The step a day's walk was left on (2 or 3); null when it never started or is done. */
export const getLeftStep = (
  progress: readonly PaydayProgress[] | null,
  dayKey: string,
) => {
  const step = progress?.find((entry) => entry.dayKey === dayKey)?.step ?? null;
  return step !== null && step < PAYDAY_DONE_STEP ? step : null;
};

/** The walk touched last on a confirmed day, when it was left half done within two weeks. */
export const getHalfDonePay = (
  progress: readonly PaydayProgress[] | null,
  confirmedKeys: ReadonlySet<string>,
  now: number,
) => {
  const [latest] = (progress ?? [])
    .filter(
      (entry) =>
        entry.updatedAt > now - RESUME_DAYS * DAY_MS &&
        confirmedKeys.has(entry.dayKey),
    )
    .sort((a, b) => b.updatedAt - a.updatedAt);
  return latest && latest.step < PAYDAY_DONE_STEP
    ? { dayKey: latest.dayKey, step: latest.step }
    : null;
};

export interface PaydayDay {
  dayKey: string;
  on: number;
  lines: readonly RecordLine[];
}

export interface PaydayContext {
  today: number;
  /** Null when no pay is planned after this one. */
  nextPayOn: number | null;
  billIds: ReadonlySet<string>;
  billPayments: Readonly<Record<string, readonly BillPayment[]>>;
  selfPaying: Readonly<Record<string, SelfPayingFacts>>;
  horizons: readonly {
    item: { id: string };
    version: { payload: HorizonSealed };
  }[];
  costPayments: Readonly<Record<string, readonly CostPayment[]>>;
  billCover: BillFillFacts['billCover'];
  lookahead: BillFillFacts['lookahead'];
  freeToSpendCents: BillFillFacts['freeToSpendCents'];
  sinceByBill: BillFillFacts['sinceByBill'];
}

export interface PaydayBillRow {
  line: RecordLine;
  payment: BillPayment | null;
  isWaiting: boolean;
  isAuto: boolean;
  isAhead: boolean;
}

export interface PaydayCostRow {
  line: RecordLine;
  horizon: HorizonSealed;
  cost: HorizonCost;
  payment: CostPayment;
}

/** A row with nothing to tick yet: paid by itself, or not due. */
export const isQuietBillRow = (
  { isAhead, isAuto, isWaiting, payment }: PaydayBillRow,
  today: number,
) =>
  isAhead || isAuto || (isWaiting && payment !== null && payment.dueOn > today);

/** One confirmed day's rows for the walk: what to do today, what is coming before the next pay, and what comes later. */
export function getPaydaySteps(day: PaydayDay, context: PaydayContext) {
  const { today, nextPayOn } = context;
  const bills: PaydayBillRow[] = day.lines
    .filter((line) => context.billIds.has(line.itemId) && line.cents > 0)
    .map((line) => {
      const payment =
        (context.billPayments[line.itemId] ?? []).find(
          (entry) => entry.dueOn >= day.on,
        ) ?? null;
      const isWaiting =
        payment !== null &&
        payment.paid === null &&
        payment.fundedCents < payment.totalCents;
      const isAuto =
        payment !== null &&
        payment.paid === null &&
        !isWaiting &&
        context.selfPaying[line.itemId] !== undefined &&
        isSelfPaying(context.selfPaying[line.itemId], payment.dueOn, today);
      const isAhead =
        payment !== null && !isWaiting && !isAuto && payment.dueOn > today;
      return { line, payment, isWaiting, isAuto, isAhead };
    });
  const costs: PaydayCostRow[] = day.lines.flatMap((line) => {
    const horizon = context.horizons.find(
      ({ item }) => item.id === line.itemId,
    );
    const cost = horizon?.version.payload.costs.find(
      ({ id }) => id === line.costId,
    );
    const payment = (context.costPayments[line.itemId] ?? []).find(
      (entry) =>
        entry.costId === line.costId &&
        entry.dueOn >= day.on &&
        !entry.paid?.isPart,
    );
    return horizon &&
      cost &&
      payment &&
      !cost.isOutside &&
      !cost.hasNoDate &&
      !line.repaysFree &&
      line.cents > 0
      ? [{ line, horizon: horizon.version.payload, cost, payment }]
      : [];
  });
  const isLater = (dueOn: number | undefined) =>
    nextPayOn !== null && dueOn !== undefined && dueOn > nextPayOn;
  const quiet = bills.filter((row) => isQuietBillRow(row, today));
  const aheadCosts = costs.filter((row) => row.payment.dueOn > today);
  return {
    today: {
      bills: bills.filter((row) => !quiet.includes(row)),
      costs: costs.filter((row) => !aheadCosts.includes(row)),
    },
    comingUp: {
      bills: quiet.filter((row) => !isLater(row.payment?.dueOn)),
      costs: aheadCosts.filter((row) => !isLater(row.payment.dueOn)),
    },
    later: {
      bills: quiet.filter((row) => isLater(row.payment?.dueOn)),
      costs: aheadCosts.filter((row) => isLater(row.payment.dueOn)),
    },
  };
}

export const isBillRowLate = (row: PaydayBillRow, facts: BillFillFacts) =>
  facts.isReady && getOldestLate(row.line.itemId, facts) !== null;

/** Paid or ticked with nothing earlier still owed, so a late bill never reads as done. */
export const isBillRowSettled = (
  row: PaydayBillRow,
  facts: BillFillFacts,
  done: ReadonlySet<string>,
) =>
  !isBillRowLate(row, facts) &&
  (row.payment ? row.payment.paid !== null : done.has(row.line.lineId));

/** How many of a pay's rows are still unticked or unpaid. */
export const countOpenTodos = ({
  bills,
  costs,
  hopIds,
  done,
}: {
  bills: readonly PaydayBillRow[];
  costs: readonly PaydayCostRow[];
  hopIds: readonly string[];
  done: ReadonlySet<string>;
}) =>
  bills.filter(({ line, payment }) =>
    payment ? payment.paid === null : !done.has(line.lineId),
  ).length +
  costs.filter(({ payment }) => !payment.paid).length +
  hopIds.filter((lineId) => !done.has(lineId)).length;

/** A bill or cost the due card lists, by the id its pay line carries. */
export interface CardedPayment {
  id: string;
  dueOn: number;
  laterDueOn: number[];
  isOverdue: boolean;
}

/** Keeps what the due card asks about: everything late, and anything due now that no pay of the walk has a line for. */
export function splitDueNow<
  Bill extends { billId: string; dueOn: number; isOverdue: boolean },
  Cost extends { costId: string; dueOn: number; isOverdue: boolean },
  Look extends { due: Bill[]; dueCosts: Cost[] },
>(lookahead: Look, listedIds: ReadonlySet<string>, firstPayOn: number): Look {
  // A pay's rows start at its own day, so what fell due before it is asked about in the card.
  const isAsked = (id: string, entry: { dueOn: number; isOverdue: boolean }) =>
    entry.isOverdue || !listedIds.has(id) || entry.dueOn < firstPayOn;
  return {
    ...lookahead,
    due: lookahead.due.filter((entry) => isAsked(entry.billId, entry)),
    dueCosts: lookahead.dueCosts.filter((entry) =>
      isAsked(entry.costId, entry),
    ),
  };
}

/** Which confirmed day's page carries what is due now: the latest confirmed pay's until a newer one is confirmed, and one of two on that date. */
export function getDueNowPlace(
  dayKey: string,
  days: readonly { dayKey: string; on: number; status: string }[],
) {
  const confirmed = days.filter((day) => day.status === 'confirmed');
  const latestOn = Math.max(...confirmed.map((day) => day.on));
  const latest = confirmed
    .filter((day) => day.on === latestOn)
    .map((day) => day.dayKey)
    .sort();
  return { isLivedOn: latest.includes(dayKey), isHolder: latest[0] === dayKey };
}

/** What "Still to pay today" names: the pays' own unpaid rows, then what the due list draws, put-offs left out. */
export const getStillToPayNames = (
  rowNames: readonly string[],
  carded: readonly ({ name: string } | { costName: string })[],
  pastCards: readonly { name: string }[],
) =>
  [
    ...rowNames,
    ...carded.map((entry) =>
      'costName' in entry ? entry.costName : entry.name,
    ),
    ...pastCards.map(({ name }) => name),
  ].filter(Boolean);

/** What is not set aside for a due payment, split into what Free to Spend covers and what stays short. */
export function getRestSplit(
  { totalCents, fundedCents }: Pick<BillPayment, 'totalCents' | 'fundedCents'>,
  shortCents: number,
) {
  const rest = Math.max(0, totalCents - fundedCents);
  const short = Math.min(rest, Math.max(0, shortCents));
  return { freeCents: rest - short, shortCents: short };
}

/** A part-funded bill's row names where the rest comes from once it is due or has a cover drawn for it. */
export const isRestSaid = (
  itemId: string,
  payment: BillPayment,
  facts: BillFillFacts,
) =>
  payment.paid === null &&
  payment.fundedCents > 0 &&
  payment.fundedCents < payment.totalCents &&
  payment.ranged === null &&
  facts.isReady &&
  facts.freeToSpendCents !== null &&
  (payment.dueOn <= facts.today ||
    getCoveredCents(facts.billCover, itemId, payment.dueOn) > 0);

/** Whether a pay's bill row itself says Free to Spend covers part of it; a late or short row says that instead. */
export const isCoverSaidByRow = (
  row: PaydayBillRow,
  nextPayOn: number | null,
  context: Omit<PaydayContext, 'nextPayOn'>,
) => {
  const { line, payment, isWaiting, isAuto, isAhead } = row;
  if (!payment || (!isWaiting && (isAuto || isAhead))) return false;
  const facts = {
    isReady: true,
    ...context,
    payments: context.billPayments,
  };
  const late = getOldestLate(line.itemId, facts);
  if (late !== null && late.dueOn < payment.dueOn) return false;
  const short = getPaymentShortCents(line.itemId, payment, facts);
  return (
    getRowShortCents(row, nextPayOn, context) === 0 &&
    isRestSaid(line.itemId, payment, facts) &&
    getRestSplit(payment, short).freeCents > 0
  );
};

/** A card already named as past due is not also coming up. */
export function omitPastCards<Card extends { cardId: string; dueOn: number }>(
  coming: readonly Card[],
  listed: readonly { cardId: string; isPastDue: boolean }[],
  today: number,
): Card[] {
  const past = new Set(
    listed.flatMap((card) => (card.isPastDue ? [card.cardId] : [])),
  );
  return coming.filter((card) => !past.has(card.cardId) && card.dueOn >= today);
}

type ShortLine = Pick<RecordLine, 'tier' | 'itemId' | 'shortBy'>;

/** What each pay leaves short, and what Free to Spend does for it: a bill's figures are its payments', the same its rows and sheets say. */
export function getPayGaps<Line extends ShortLine>(
  pays: readonly { payOn: DateOnly; lines: readonly Line[] }[],
  billIds: ReadonlySet<string>,
  payDays: readonly { on: DateOnly }[],
  facts: BillFillFacts,
) {
  const getNextOn = (payOn: DateOnly) =>
    payDays.reduce<DateOnly | undefined>(
      (next, { on }) =>
        on > payOn && (next === undefined || on < next) ? on : next,
      undefined,
    );
  // Once its following payday has come, today's payments are another pay's to answer for.
  const isClosed = (payOn: DateOnly) =>
    (getNextOn(payOn) ?? Infinity) <= facts.today;
  // Its late payments, then the ones this pay is the last before, or the next it only saves toward.
  const getPayments = (billId: string, payOn: DateOnly) => {
    const unpaid = (facts.payments[billId] ?? []).filter(
      (payment) =>
        payment.paid === null &&
        payment.dueOn >= (facts.sinceByBill[billId] ?? 0),
    );
    const nextOn = getNextOn(payOn);
    const ahead = unpaid.filter(
      (payment) => payment.dueOn >= facts.today && payment.payOn >= payOn,
    );
    const before = ahead.filter(
      (payment) => nextOn === undefined || payment.payOn < nextOn,
    );
    return [
      ...unpaid.filter((payment) => payment.dueOn < facts.today),
      ...(before.length > 0 ? before : ahead.slice(0, 1)),
    ];
  };
  const lines = pays
    .flatMap(({ payOn, lines: ofPay }) =>
      ofPay.map((line) => ({ line, payOn })),
    )
    .filter(
      ({ line }) =>
        line.shortBy > 0 && (line.tier === 'must' || billIds.has(line.itemId)),
    );
  return lines
    .filter(
      ({ line }, index) =>
        !billIds.has(line.itemId) ||
        lines.findIndex((other) => other.line.itemId === line.itemId) === index,
    )
    .map(({ line }) => {
      const ofItem = lines.filter((other) => other.line.itemId === line.itemId);
      const open = ofItem.filter((other) => !isClosed(other.payOn));
      const asRecorded = (shortCents: Cents) => ({
        line,
        coveredCents: 0,
        shortCents,
        dueOn: null,
        covers: [],
      });
      if (!billIds.has(line.itemId)) return asRecorded(line.shortBy);
      if (open.length === 0)
        return asRecorded(
          ofItem.reduce((sum, other) => sum + other.line.shortBy, 0),
        );
      // Each walked pay short on this bill may be the last before a different payment.
      const payments = [
        ...new Set(
          open.flatMap((other) => getPayments(line.itemId, other.payOn)),
        ),
      ];
      const covers = payments.flatMap((payment) => {
        const cents =
          getPaymentStanding(line.itemId, payment, facts).cover?.coveredCents ??
          0;
        return cents > 0 ? [{ dueOn: payment.dueOn, cents }] : [];
      });
      return {
        line,
        covers,
        dueOn:
          payments.find(
            (payment) => getPaymentShortCents(line.itemId, payment, facts) > 0,
          )?.dueOn ?? null,
        coveredCents: covers.reduce((sum, cover) => sum + cover.cents, 0),
        shortCents: payments.reduce(
          (sum, payment) =>
            sum + getPaymentShortCents(line.itemId, payment, facts),
          0,
        ),
      };
    });
}

/** What a pay still leaves uncovered: the one figure its row, its calendar day and the payday steps say. */
export const getPayShortCents = (
  pay: { payOn: DateOnly; lines: readonly ShortLine[] },
  billIds: ReadonlySet<string>,
  payDays: readonly { on: DateOnly }[],
  facts: BillFillFacts,
) =>
  getPayGaps([pay], billIds, payDays, facts).reduce(
    (sum, gap) => sum + gap.shortCents,
    0,
  );

export const getCoverKey = (billId: string, dueOn: number) =>
  `${billId}:${dueOn}`;

/** Where each payment's cover is said: on the row for that payment, else summed by bill for a sentence; neither when the row says it already. */
export function placeCovers(
  gaps: readonly {
    billId: string;
    covers: readonly { dueOn: number; cents: Cents }[];
  }[],
  rows: readonly { billId: string; dueOn: number; saysCover: boolean }[],
) {
  const saidByKey = new Map(
    rows.map((row) => [getCoverKey(row.billId, row.dueOn), row.saysCover]),
  );
  const covers = gaps.flatMap(({ billId, covers: ofBill }) =>
    ofBill.map((cover) => ({
      ...cover,
      billId,
      key: getCoverKey(billId, cover.dueOn),
    })),
  );
  return {
    onRows: Object.fromEntries(
      covers
        .filter((cover) => saidByKey.get(cover.key) === false)
        .map((cover) => [cover.key, cover.cents]),
    ),
    elsewhere: gaps.flatMap(({ billId }) => {
      const cents = covers
        .filter((cover) => cover.billId === billId && !saidByKey.has(cover.key))
        .reduce((sum, cover) => sum + cover.cents, 0);
      return cents > 0 ? [{ billId, cents }] : [];
    }),
  };
}

/** The bills short by more than their own rows say: a card entry says each of its payments, a to-do row only its own, and neither past an earlier late one. */
export const getUnsaidGaps = <Gap extends { billId: string; short: Cents }>(
  gaps: readonly Gap[],
  carded: readonly Omit<CardedPayment, 'isOverdue'>[],
  rows: readonly { billId: string; dueOn: number }[],
  facts: BillFillFacts,
) =>
  gaps.filter(({ billId, short }) => {
    const late = getOldestLate(billId, facts);
    const said = [
      ...carded
        .filter((entry) => entry.id === billId)
        .flatMap((entry) => [entry.dueOn, ...entry.laterDueOn]),
      ...rows
        .filter(
          (row) =>
            row.billId === billId && (late === null || late.dueOn >= row.dueOn),
        )
        .map((row) => row.dueOn),
    ];
    const saidCents = (facts.payments[billId] ?? [])
      .filter((payment) => said.includes(payment.dueOn))
      .reduce(
        (sum, payment) => sum + getPaymentShortCents(billId, payment, facts),
        0,
      );
    return short > saidCents;
  });

/** No all-clear while a bill is late or anything is still in the due list. */
export const isEveryBillSettled = ({
  doneCount,
  readyCount,
  hasLateBill,
  dueCount,
}: {
  doneCount: number;
  readyCount: number;
  hasLateBill: boolean;
  dueCount: number;
}) => doneCount === readyCount && !hasLateBill && dueCount === 0;

interface PaidMark {
  paidOn: number;
  amountCents: number;
  auto?: unknown;
}

/** The bills and costs the person marked paid today from the due list, which no row of these pays shows. */
export function getPaidToday<
  Bill extends { dueOn: number; paid: PaidMark | null },
  Cost extends { costId: string; dueOn: number; paid: PaidMark | null },
>({
  billPayments,
  costPayments,
  listedIds,
  firstPayOn,
  today,
}: {
  billPayments: Readonly<Record<string, readonly Bill[]>>;
  costPayments: Readonly<Record<string, readonly Cost[]>>;
  listedIds: ReadonlySet<string>;
  firstPayOn: number;
  today: number;
}) {
  const isFromList = (
    id: string,
    payment: { dueOn: number; paid: PaidMark | null },
    all: readonly { dueOn: number }[],
  ) => {
    // The pay's row stands for the first payment due from its own day on.
    const row = all.find((other) => other.dueOn >= firstPayOn);
    return (
      payment.paid !== null &&
      payment.paid.paidOn === today &&
      !payment.paid.auto &&
      payment.dueOn <= today &&
      !(listedIds.has(id) && row?.dueOn === payment.dueOn)
    );
  };
  return {
    bills: Object.entries(billPayments).flatMap(([billId, all]) =>
      all
        .filter((payment) => isFromList(billId, payment, all))
        .map((payment) => ({ billId, payment })),
    ),
    costs: Object.entries(costPayments).flatMap(([itemId, all]) =>
      all
        .filter((payment) =>
          isFromList(
            payment.costId,
            payment,
            all.filter((other) => other.costId === payment.costId),
          ),
        )
        .map((payment) => ({ itemId, payment })),
    ),
  };
}

/** Leaves out the rows the due card already asks about: the same payment, or any row of something it lists as late. */
export function omitCardedRows<
  Row extends { line: RecordLine; payment: { dueOn: number } | null },
>(rows: readonly Row[], carded: readonly CardedPayment[]) {
  return rows.filter(
    ({ line, payment }) =>
      !carded.some(
        (entry) =>
          entry.id === (line.costId ?? line.itemId) &&
          (entry.isOverdue ||
            payment === null ||
            entry.dueOn === payment.dueOn ||
            entry.laterDueOn.includes(payment.dueOn)),
      ),
  );
}

/** Leaves out the rows of a bill or cost the due card lists, whichever of its payments the row is for. */
export function omitCardedItems<Row extends { line: RecordLine }>(
  rows: readonly Row[],
  carded: readonly CardedPayment[],
) {
  return rows.filter(
    ({ line }) =>
      !carded.some((entry) => entry.id === (line.costId ?? line.itemId)),
  );
}

export const getNextPayOn = (on: number, days: readonly { on: number }[]) => {
  const later = days.map((day) => day.on).filter((other) => other > on);
  return later.length === 0 ? null : Math.min(...later);
};

/** What a bill due by the next pay is short, the figure its own sheet shows. */
export const getRowShortCents = (
  { line, isWaiting, payment }: PaydayBillRow,
  nextPayOn: number | null,
  context: Pick<
    PaydayContext,
    | 'today'
    | 'billCover'
    | 'lookahead'
    | 'billPayments'
    | 'freeToSpendCents'
    | 'sinceByBill'
  >,
) =>
  isWaiting && payment && (nextPayOn === null || payment.dueOn <= nextPayOn)
    ? getPaymentShortCents(line.itemId, payment, {
        isReady: true,
        ...context,
        payments: context.billPayments,
      })
    : 0;

export interface ComingUpItem {
  kind: 'bill' | 'cost' | 'card';
  itemId: string;
  costId: string | null;
  name: string;
  dueOn: number;
  cents: number;
  shortCents: number;
  isSelfPaying: boolean;
}

export function getComingUp(
  walks: readonly { day: PaydayDay; nextPayOn: number | null }[],
  progress: readonly PaydayProgress[] | null,
  context: Omit<PaydayContext, 'nextPayOn'>,
): ComingUpItem[] {
  const items = walks.flatMap(({ day, nextPayOn }) => {
    const walked = progress?.find((entry) => entry.dayKey === day.dayKey);
    if (!walked || walked.step < PAYDAY_DONE_STEP) return [];
    const { comingUp } = getPaydaySteps(day, {
      ...context,
      today: todayAsUtcDate(walked.updatedAt),
      nextPayOn,
    });
    const bills = comingUp.bills.flatMap((row): ComingUpItem[] =>
      row.payment && row.payment.paid === null
        ? [
            {
              kind: 'bill',
              itemId: row.line.itemId,
              costId: null,
              name: getLineTitle(row.line),
              dueOn: row.payment.dueOn,
              cents: row.payment.fundedCents,
              shortCents: getRowShortCents(row, nextPayOn, context),
              isSelfPaying: row.isAuto,
            },
          ]
        : [],
    );
    const costs = comingUp.costs.flatMap((row): ComingUpItem[] =>
      row.payment.paid === null
        ? [
            {
              kind: 'cost',
              itemId: row.line.itemId,
              costId: row.cost.id,
              name: HORIZON_WORDS.costLineName(row.cost.name, row.horizon.name),
              dueOn: row.payment.dueOn,
              cents: row.payment.totalCents,
              shortCents: 0,
              isSelfPaying: false,
            },
          ]
        : [],
    );
    return [...bills, ...costs];
  });
  const merged = items
    .filter((item) => item.dueOn >= context.today)
    .reduce(
      (byDue, item) =>
        byDue.set(`${item.costId ?? item.itemId}:${item.dueOn}`, item),
      new Map<string, ComingUpItem>(),
    );
  return [...merged.values()];
}

export type LineNote = 'short' | 'completes' | 'dueSoon';

/** Why a pay's line carries a note: it runs short, this pay finishes setting it aside, or it is due within a week. */
export function getLineNote(
  line: {
    shortBy: number;
    pairing: { state: string } | null;
    cents: number;
    bill: {
      setAsideCents?: number;
      totalCents: number;
      dueOn: number;
    } | null;
  },
  today: number,
): LineNote | null {
  if (line.shortBy > 0 || line.pairing?.state === 'held') return 'short';
  if (!line.bill) return null;
  const { setAsideCents = 0, totalCents, dueOn } = line.bill;
  if (
    setAsideCents > 0 &&
    setAsideCents < totalCents &&
    line.cents + setAsideCents >= totalCents
  )
    return 'completes';
  return dueOn - today <= SOON_DAYS * DAY_MS ? 'dueSoon' : null;
}

/** A Want or Should getting less on a pay still coming is the plan at work, not a warning. */
export const isShortWarned = (line: {
  tier: Priority;
  bill: object | null;
  pairing: { state: string } | null;
}) =>
  line.tier === 'must' || line.bill !== null || line.pairing?.state === 'held';

/** The note a coming pay's row carries under it; `isFix` is the look-ahead saying this pay runs short. */
export function getShownNote(
  line: Parameters<typeof getLineNote>[0] & Parameters<typeof isShortWarned>[0],
  today: number,
  isFix: boolean,
): LineNote | null {
  const note = getLineNote(line, today) ?? (isFix ? 'short' : null);
  return note === 'short' && !isShortWarned(line) ? null : note;
}

// Money already held for a line is what its Top up releases; any other line needs some left over.
export const canTopUp = (
  line: { pairing: { state: string; heldCents: number } | null },
  dayLeftCents: number,
) =>
  line.pairing?.state === 'held'
    ? line.pairing.heldCents > 0
    : dayLeftCents > 0;

/** Marking it paid would take part of it from Free to Spend, so only its own row does that. */
export const isPartFunded = (
  payment: Pick<BillPayment, 'paid' | 'fundedCents' | 'totalCents'> | null,
) =>
  payment !== null &&
  payment.paid === null &&
  payment.fundedCents < payment.totalCents;

/** The figure a bill's row leads with: what is owed once it is due, never this pay's share of it. */
export function getRowAmountCents({
  row,
  lateCents,
  today,
}: {
  row: {
    line: { cents: number };
    payment: Pick<BillPayment, 'paid' | 'dueOn' | 'totalCents'> | null;
    isAuto: boolean;
    isAhead: boolean;
    isWaiting: boolean;
  };
  /** An older late payment the row stands for, when there is one. */
  lateCents: number | null;
  today: number;
}) {
  const { line, payment, isAuto, isAhead, isWaiting } = row;
  if (lateCents !== null) return lateCents;
  if (payment && payment.paid === null && payment.dueOn <= today)
    return payment.totalCents;
  return isAuto || isAhead || isWaiting || !payment
    ? line.cents
    : (payment.paid?.amountCents ?? payment.totalCents);
}

/** Whether a line's note is worth opening its group for: a Want or Should that only came up short is not. */
export const isGroupNote = (
  line: Parameters<typeof getLineNote>[0] & { tier: Priority },
  today: number,
) => {
  const note = getLineNote(line, today);
  if (note !== 'short') return note !== null;
  return isShortWarned(line);
};

let requestedWalk: string | null = null;

export const requestPaydayWalk = (dayKey: string) => {
  requestedWalk = dayKey;
};

export const isPaydayWalkRequested = (dayKey: string) =>
  requestedWalk === dayKey;

export const clearPaydayWalkRequest = () => {
  requestedWalk = null;
};

/** Back from a step goes where Next came from: a step with nothing to do was never shown on the way forward. */
export const getBackStep = (step: number, isNothingToDo: boolean) =>
  step === 3 && isNothingToDo ? 1 : step - 1;
