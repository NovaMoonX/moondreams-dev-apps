// Generated from src/apps/runway/engine/lookahead.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import {
  CUSHION_DAYS,
  getCostLineName,
  INCOME_END_GAP_DAYS,
} from './engineConstants.js';
import type {
  Cents,
  DateOnly,
  HorizonCost,
  HorizonRest,
  HorizonState,
  MoneyRange,
  Priority,
  Stance,
} from '../runwayTypes.js';

import { isSelfPaying } from './autoPay.js';
import type { ComingDay } from './comingDays.js';
import { getCoveredCents, type BillCover } from './billCover.js';
import type { BillPayment } from './demands.js';
import type { BillProgressInput } from './progress.js';
import type { Draft } from './draft.js';
import { addUtcDays, DAY_MS } from './dates.js';
import type { FundedDay } from './progress.js';
import type { GoalCover } from './horizonGoal.js';
import {
  isPaymentSettled,
  lessPaidParts,
  listCostPayments,
  listHorizonPayments,
  planHorizon,
  type CostPaidEntry,
} from './horizon.js';
import { getCostNameKey } from './parts.js';
import { effectiveStance, pick } from './stance.js';

/** What the days already walked leave behind for the next one, assuming each was confirmed as drafted and nothing was spent. */
export interface LookaheadCarry {
  /** What each bill was given by the walked days. */
  funded: Record<string, FundedDay[]>;
  /** What each other item (envelope, goal) was given by the walked days. */
  added: Record<string, Cents>;
  /** The cost payments that fell due since the walk began, taken as marked paid. */
  paid: Record<string, NonNullable<BillProgressInput['costPaid']>>;
  /** What the money held when each payment fell due left of it unpaid, read once. */
  short: UnfundedCost[];
}

export interface LookaheadDraft {
  draft: Draft;
  names: Record<string, { name: string }>;
}

export type LookaheadProblem =
  | {
      kind: 'noIncome';
      on: DateOnly;
      billId: string;
      name: string;
      /** `noIncome`: no pay comes before it is due; `noPick`: the pay it is set to come from does not; `short`: pays do come but carry less than it needs. */
      reason: 'noIncome' | 'noPick' | 'short';
      /** What no pay carries. */
      shortBy: Cents;
    }
  | {
      kind: 'short';
      on: DateOnly;
      dayKey: string;
      itemId: string;
      /** The Horizon cost a line saves toward; null elsewhere, so an item's costs are never mistaken for one another. */
      costId: string | null;
      name: string;
      shortBy: Cents;
      isBill: boolean;
      tier: Priority;
    };

/** A Horizon item as the lookahead reads it: what it holds now and the costs it plans. */
export interface LookaheadHorizonItem {
  id: string;
  name: string;
  rest: HorizonRest;
  costs: readonly HorizonCost[];
  heldCents: Cents;
  /** The goal the item draws its costs from; null or missing when it has none. */
  goalCover?: GoalCover | null;
  /** A finished or called-off item asks nothing and is never warned about; read as open when missing. */
  state?: HorizonState;
  /** Payments already marked paid; they ask nothing and are not warned about. A part (one of several charges that pay it) settles nothing: it only lowers what the payment still asks. */
  paid?: readonly {
    costId: string;
    dueOn: DateOnly;
    amountCents?: Cents;
    isPart?: boolean;
  }[];
}

/** A Horizon warning that is not a gap in the plan: it never moves `holdsThrough` and is not in `problems`. */
export type HorizonShort =
  | {
      /** An item whose rest is decided later runs out of money for a payment. */
      kind: 'later';
      itemId: string;
      name: string;
      dueOn: DateOnly;
      shortCents: Cents;
    }
  | {
      /** The pays set to carry a cost's payment give less than it needs by its due day. */
      kind: 'pays';
      itemId: string;
      name: string;
      dueOn: DateOnly;
      shortCents: Cents;
    }
  | {
      /** A cost due before its picked pay is fronted by Free to Spend, which then falls below zero. */
      kind: 'fronted';
      itemId: string;
      /** The cost's own name. */
      name: string;
      dueOn: DateOnly;
      /** The part of this cost Free to Spend cannot front on the due date. */
      shortCents: Cents;
      /** The picked pay that gives it back. */
      payOn: DateOnly;
    };

export interface LookaheadInput {
  today: DateOnly;
  /** The last day the plan is looked at. */
  horizon: DateOnly;
  /** The coming income days, in order. */
  days: readonly ComingDay[];
  bills: readonly {
    id: string;
    name: string;
    since: DateOnly;
    /** The bill is set to come from one named pay, which may not be there. */
    isPick?: boolean;
    /** No due date yet: the plan sets nothing aside for it. */
    isUndated: boolean;
    /** The bill pays itself (from Track up): a payment the app handles is not listed to pay (`isSelfPaying`). */
    paysItself?: boolean;
    undoneDueOn?: readonly DateOnly[];
    paysItselfFrom?: DateOnly | null;
    isAtLink?: boolean;
  }[];
  payments: Readonly<Record<string, BillPayment[]>>;
  /** The Horizon items in the plan; none when the caller has none. */
  horizonItems?: readonly LookaheadHorizonItem[];
  /** What the Horizon items' payments are planned at; defaults to the safe end. */
  stance?: Stance;
  /** Free to Spend now; null or missing leaves a fronted payment unchecked. */
  freeToSpendCents?: Cents | null;
  /** What Free to Spend covers of each bill payment its pays won't carry in time; none when missing. */
  billCover?: Pick<BillCover, 'payments'> | null;
  /** The draft for one day given what the days before it left behind; null when the day has none. */
  draftOf: (day: ComingDay, carry: LookaheadCarry) => LookaheadDraft | null;
}

export interface Lookahead {
  hasBills: boolean;
  /** The last day the plan holds; null when it fails on the first day it looks at. */
  holdsThrough: DateOnly | null;
  /** In date order. */
  problems: LookaheadProblem[];
  /** The first short line on each income day, by day key. */
  shortByDay: Record<string, Extract<LookaheadProblem, { kind: 'short' }>>;
  /** The soonest income day on which any item's own line is short, whatever its priority, with the draft it was walked from; null when every day covers everything. */
  firstShortDay: {
    dayKey: string;
    on: DateOnly;
    draft: Pick<Draft, 'lines'>;
  } | null;
  shortDays: NonNullable<Lookahead['firstShortDay']>[];
  /** The last income day when nothing follows it for a long stretch. */
  incomeEndsOn: DateOnly | null;
  /** Bills to pay now: the first unpaid payment of each bill due today or before, soonest first (a tie by name), with the due dates of the unpaid ones after it. They are to-dos, not gaps in the plan, so they are not in `problems`. */
  due: {
    billId: string;
    name: string;
    dueOn: DateOnly;
    /** The day the person pays it, on or before `dueOn`; it is late only once `dueOn` has passed. */
    payOn: DateOnly;
    isOverdue: boolean;
    laterDueOn: DateOnly[];
  }[];
  /** Costs to pay now: the first unpaid payment of each cost inside the plan that is due today or before, soonest first (a tie by name), with the due dates of the unpaid ones after it. A cost paid outside the plan, or one with no set date, is never listed. They are to-dos, not gaps in the plan, so they are not in `problems`. */
  dueCosts: {
    itemId: string;
    itemName: string;
    costId: string;
    costName: string;
    dueOn: DateOnly;
    isOverdue: boolean;
    laterDueOn: DateOnly[];
  }[];
  /** Bills with no due date yet, in the order given. They never stop the plan, so they are not in `problems`. */
  undated: { billId: string; name: string }[];
  /** Horizon shortfalls and fronted payments Free to Spend cannot cover, soonest first. They never stop the plan, so they are not in `problems`. */
  horizonShort: HorizonShort[];
  /** Each walked income day: what it brings in, what its draft leaves free to spend and what it gives each item. */
  steps: {
    dayKey: string;
    on: DateOnly;
    moneyCents: Cents;
    freeCents: Cents;
    lines: { itemId: string; cents: Cents; shortBy: Cents }[];
  }[];
}

interface UnfundedCost {
  itemId: string;
  costId: string;
  dueOn: DateOnly;
  cents: Cents;
}

const EMPTY_CARRY: LookaheadCarry = {
  funded: {},
  added: {},
  paid: {},
  short: [],
};
const PROBLEM_RANK = { noIncome: 0, short: 1 } as const;

const TIER_RANK: Record<Priority, number> = { must: 0, should: 1, want: 2 };
const getTierRank = (problem: LookaheadProblem) =>
  problem.kind === 'short' ? TIER_RANK[problem.tier] : 0;

/** The one order problems are listed in: date, then kind, then priority, then name. */
export function sortProblems(problems: readonly LookaheadProblem[]) {
  const result = [...problems].sort(
    (a, b) =>
      a.on - b.on ||
      PROBLEM_RANK[a.kind] - PROBLEM_RANK[b.kind] ||
      getTierRank(a) - getTierRank(b) ||
      (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
  );
  return result;
}

/** Whether two lookaheads say the same to a person: how far the plan holds and every problem. */
export function isSameLookahead(before: Lookahead, after: Lookahead) {
  const key = (look: Lookahead) =>
    JSON.stringify([look.holdsThrough, sortProblems(look.problems)]);
  const result = key(before) === key(after);
  return result;
}

const nextCarry = (
  carry: LookaheadCarry,
  day: ComingDay,
  draft: Draft,
): LookaheadCarry =>
  draft.lines.reduce<LookaheadCarry>((acc, line) => {
    if (line.cents <= 0 || line.repaysFree) return acc;
    if (line.bill !== null) {
      const entry: FundedDay = {
        dayKey: day.dayKey,
        on: day.on,
        cents: line.cents,
      };
      return {
        ...acc,
        funded: {
          ...acc.funded,
          [line.itemId]: [...(acc.funded[line.itemId] ?? []), entry],
        },
      };
    }
    return {
      ...acc,
      added: {
        ...acc.added,
        [line.itemId]: (acc.added[line.itemId] ?? 0) + line.cents,
      },
    };
  }, carry);

/** Reads each cost payment that fell due before `on` against what the item held: one covered in full is taken as marked paid and its money spent, and a short one is noted and stays unpaid, first in line for later money, as it does once the pays are confirmed. */
const payPassedCosts = (
  input: LookaheadInput,
  carry: LookaheadCarry,
  on: DateOnly,
): LookaheadCarry =>
  (input.horizonItems ?? []).reduce<LookaheadCarry>((acc, item) => {
    const known = acc.paid[item.id] ?? [];
    const { rest } = item;
    const picked =
      rest.kind === 'onePay'
        ? input.days.find((day) => day.dayKey === rest.dayKey)
        : undefined;
    const all = listHorizonPayments(
      item.costs.filter(({ isOutside }) => !isOutside),
      input.horizon,
      input.stance ?? 'conservative',
      [],
      item.state ?? 'open',
    );
    // A payment due before its picked pay waits for that pay to be walked, since the pay carries it.
    const awaitsPick = (costId: string, dueOn: DateOnly) =>
      picked !== undefined &&
      picked.on >= on &&
      all.find((payment) => payment.costId === costId)?.dueOn === dueOn;
    const passed = all.filter(
      ({ costId, dueOn }) =>
        dueOn < on &&
        !awaitsPick(costId, dueOn) &&
        !isPaymentSettled([...(item.paid ?? []), ...known], costId, dueOn),
    );
    if (passed.length === 0) return acc;
    const { covers } = planHorizon(
      item,
      item.heldCents + (acc.added[item.id] ?? 0),
      passed.map((payment) => lessPaidParts(payment, item.paid)),
      item.goalCover ?? null,
    );
    const covered = covers.filter(
      (cover) => cover.coveredCents >= cover.totalCents,
    );
    const spentCents = covered.reduce(
      (sum, { coveredCents }) => sum + coveredCents,
      0,
    );
    const marks: CostPaidEntry[] = covered.map(
      ({ costId, dueOn, totalCents }) => ({
        moveId: `walk_${costId}_${dueOn}`,
        costId,
        dueOn,
        amountCents: totalCents,
        paidOn: dueOn,
        fromFreeCents: 0,
        mark: 'item',
        purchaseId: null,
        fromGoalCents: 0,
        goalId: null,
        isPart: false,
        closesParts: false,
      }),
    );
    const isCarried = rest.kind === 'pays' || rest.kind === 'onePay';
    const short = (isCarried ? covers : []).filter(
      (cover) =>
        cover.dueOn >= input.today &&
        cover.coveredCents < cover.totalCents &&
        !acc.short.some(
          (entry) =>
            entry.itemId === item.id &&
            entry.costId === cover.costId &&
            entry.dueOn === cover.dueOn,
        ),
    );
    return {
      ...acc,
      added: {
        ...acc.added,
        [item.id]: (acc.added[item.id] ?? 0) - spentCents,
      },
      paid: { ...acc.paid, [item.id]: [...known, ...marks] },
      short: [
        ...acc.short,
        ...short.map((cover) => ({
          itemId: item.id,
          costId: cover.costId,
          dueOn: cover.dueOn,
          cents: cover.totalCents - cover.coveredCents,
        })),
      ],
    };
  }, carry);

/** A cost is named by itself, joined with its item only when another item's cost on the day shares the name. */
const getShortName = (
  line: Draft['lines'][number],
  lines: Draft['lines'],
  names: LookaheadDraft['names'],
) => {
  const itemName = names[line.itemId]?.name ?? '';
  const costName = line.costId
    ? names[getCostNameKey(line.itemId, line.costId)]?.name
    : undefined;
  if (costName === undefined) return itemName;
  const isShared = lines.some(
    (other) =>
      other.itemId !== line.itemId &&
      other.costId &&
      names[getCostNameKey(other.itemId, other.costId)]?.name === costName,
  );
  return isShared ? getCostLineName(costName, itemName) : costName;
};

/** Every Must that goes unfunded, and every bill or cost payment that falls due before the next income day and is not set aside in full, in the draft's own order. */
const findShorts = (
  day: ComingDay,
  nextOn: DateOnly,
  result: LookaheadDraft,
): Extract<LookaheadProblem, { kind: 'short' }>[] =>
  result.draft.lines
    .filter(
      (entry) =>
        entry.shortBy > 0 &&
        (entry.tier === 'must' ||
          (entry.bill !== null &&
            (entry.bill.payOn ?? entry.bill.dueOn) < nextOn) ||
          (entry.cost != null && entry.cost.dueOn < nextOn)),
    )
    .map((line) => ({
      kind: 'short',
      on: day.on,
      dayKey: day.dayKey,
      itemId: line.itemId,
      costId: line.costId ?? null,
      name: getShortName(line, result.draft.lines, result.names),
      shortBy: line.shortBy,
      isBill: line.bill !== null,
      tier: line.tier,
    }));

/** The first payment of each bill that is due today or past due and not marked paid, since the bill began to be tracked. */
export const findDue = (
  input: Pick<LookaheadInput, 'bills' | 'payments' | 'today'>,
): Lookahead['due'] =>
  input.bills
    .flatMap((bill) => {
      const unpaid = (input.payments[bill.id] ?? []).filter(
        (payment) =>
          payment.paid === null &&
          payment.payOn <= input.today &&
          payment.dueOn >= bill.since &&
          !isSelfPaying(bill, payment.dueOn, input.today),
      );
      const first = unpaid[0];
      return first
        ? [
            {
              billId: bill.id,
              name: bill.name,
              dueOn: first.dueOn,
              payOn: first.payOn,
              isOverdue: first.dueOn < input.today,
              laterDueOn: unpaid.slice(1).map((payment) => payment.dueOn),
            },
          ]
        : [];
    })
    .sort((a, b) => a.payOn - b.payOn || a.name.localeCompare(b.name));

/** The first payment of each cost inside the plan that is due today or past due and not marked paid. */
const findDueCosts = (input: LookaheadInput): Lookahead['dueCosts'] =>
  (input.horizonItems ?? [])
    .filter((item) => (item.state ?? 'open') === 'open')
    .flatMap((item) =>
      item.costs
        .filter(({ isOutside, hasNoDate }) => !isOutside && !hasNoDate)
        .flatMap((cost) => {
          const unpaid = listCostPayments(
            cost,
            input.today,
            input.stance ?? 'conservative',
          ).filter(({ dueOn }) => !isPaymentSettled(item.paid, cost.id, dueOn));
          const [first] = unpaid;
          return first
            ? [
                {
                  itemId: item.id,
                  itemName: item.name,
                  costId: cost.id,
                  costName: cost.name,
                  dueOn: first.dueOn,
                  isOverdue: first.dueOn < input.today,
                  laterDueOn: unpaid.slice(1).map(({ dueOn }) => dueOn),
                },
              ]
            : [];
        }),
    )
    .sort((a, b) => a.dueOn - b.dueOn || a.costName.localeCompare(b.costName));

/** The first payment of each bill that the pays before it, and what Free to Spend covers of it, are not set to carry in full: none comes before it, the pay it names does not, or what is pinned leaves some of it. */
const findNoIncome = (
  input: LookaheadInput,
  walkedFunded: LookaheadCarry['funded'],
): LookaheadProblem[] =>
  input.bills.flatMap((bill) => {
    const unfunded = (input.payments[bill.id] ?? []).find(
      (payment) =>
        payment.paid === null &&
        payment.payOn > input.today &&
        payment.payOn <= input.horizon &&
        payment.fundedCents +
          payment.parts.reduce((sum, part) => sum + part.cents, 0) +
          getCoveredCents(input.billCover ?? null, bill.id, payment.dueOn) <
          payment.totalCents,
    );
    if (!unfunded) return [];
    const partKeys = new Set(unfunded.parts.map((part) => part.day.dayKey));
    const walked = (walkedFunded[bill.id] ?? [])
      .filter((entry) => partKeys.has(entry.dayKey))
      .reduce((sum, entry) => sum + entry.cents, 0);
    const shortBy = Math.max(
      0,
      unfunded.totalCents -
        unfunded.fundedCents -
        walked -
        getCoveredCents(input.billCover ?? null, bill.id, unfunded.dueOn),
    );
    const reason =
      unfunded.parts.length > 0
        ? 'short'
        : bill.isPick === true
          ? 'noPick'
          : 'noIncome';
    return [
      {
        kind: 'noIncome',
        on: unfunded.payOn,
        billId: bill.id,
        name: bill.name,
        reason,
        shortBy,
      },
    ];
  });

/** Each item's soonest cost payment left short on its due day by what was held and what the walked pays gave. */
const findPayShort = (
  input: LookaheadInput,
  steps: Lookahead['steps'],
  unfunded: readonly UnfundedCost[],
): HorizonShort[] =>
  (input.horizonItems ?? []).flatMap((item): HorizonShort[] => {
    const { rest } = item;
    // While the picked pay is still coming, a payment it asks nothing for is not short of it.
    const isIdlePick =
      rest.kind === 'onePay' &&
      steps.some((step) => step.dayKey === rest.dayKey) &&
      !steps.some(
        (step) =>
          step.dayKey === rest.dayKey &&
          step.lines.some((line) => line.itemId === item.id),
      );
    const own = isIdlePick
      ? []
      : unfunded.filter((entry) => entry.itemId === item.id);
    if (own.length === 0) return [];
    const dueOn = Math.min(...own.map((entry) => entry.dueOn));
    return [
      {
        kind: 'pays',
        itemId: item.id,
        name: item.name,
        dueOn,
        shortCents: own
          .filter((entry) => entry.dueOn === dueOn)
          .reduce((sum, entry) => sum + entry.cents, 0),
      },
    ];
  });

/** A `later` item's first uncovered payment, and every cost payment fronted by Free to Spend (due before the pay picked for it) when the simulated Free to Spend, walked pay by pay, is below zero on its due date and the picked pay's own line is not already short. Outside costs and items are never read. */
const findHorizonShort = (
  input: LookaheadInput,
  steps: Lookahead['steps'],
  problems: readonly LookaheadProblem[],
  unfunded: readonly UnfundedCost[],
): HorizonShort[] => {
  const stance = input.stance ?? 'conservative';
  const items = (input.horizonItems ?? []).map((item) => {
    const all = listHorizonPayments(
      item.costs,
      input.horizon,
      stance,
      [],
      item.state ?? 'open',
    );
    const open = all
      .filter(
        ({ costId, dueOn }) => !isPaymentSettled(item.paid, costId, dueOn),
      )
      .map((payment) => lessPaidParts(payment, item.paid));
    return {
      item,
      all,
      covers: planHorizon(item, item.heldCents, open, item.goalCover ?? null),
    };
  });
  const later = items.flatMap(({ item, covers }): HorizonShort[] => {
    const { shortfall } = covers;
    return shortfall && shortfall.dueOn >= input.today
      ? [
          {
            kind: 'later',
            itemId: item.id,
            name: item.name,
            dueOn: shortfall.dueOn,
            shortCents: shortfall.shortCents,
          },
        ]
      : [];
  });
  const fronted = items.flatMap(({ item, all, covers }) => {
    const { rest } = item;
    const picked =
      rest.kind === 'onePay'
        ? input.days.find((day) => day.dayKey === rest.dayKey)
        : undefined;
    if (!picked) return [];
    return covers.covers
      .filter(
        (cover) =>
          cover.coveredCents < cover.totalCents &&
          cover.dueOn >= input.today &&
          cover.dueOn < picked.on &&
          all.find((payment) => payment.costId === cover.costId)?.dueOn ===
            cover.dueOn,
      )
      .map((cover) => ({
        itemId: item.id,
        costId: cover.costId,
        name:
          item.costs.find(({ id }) => id === cover.costId)?.name ?? item.name,
        dueOn: cover.dueOn,
        payOn: picked.on,
        needCents: cover.totalCents - cover.coveredCents,
      }));
  });
  const base = input.freeToSpendCents;
  const warned = fronted.flatMap((entry): HorizonShort[] => {
    if (base === null || base === undefined) return [];
    // The picked pay's own short line already warns about this cost.
    const isPayShort = problems.some(
      (problem) =>
        problem.kind === 'short' &&
        problem.costId === entry.costId &&
        problem.on === entry.payOn,
    );
    if (isPayShort) return [];
    const free =
      base +
      steps
        .filter((step) => step.on <= entry.dueOn)
        .reduce((sum, step) => sum + step.freeCents, 0) -
      fronted
        .filter(
          (other) => other.dueOn <= entry.dueOn && other.payOn > entry.dueOn,
        )
        .reduce((sum, other) => sum + other.needCents, 0);
    return free < 0
      ? [
          {
            kind: 'fronted',
            itemId: entry.itemId,
            name: entry.name,
            dueOn: entry.dueOn,
            shortCents: Math.min(entry.needCents, -free),
            payOn: entry.payOn,
          },
        ]
      : [];
  });
  const result = [
    ...later,
    ...findPayShort(input, steps, unfunded),
    ...warned,
  ].sort((a, b) => a.dueOn - b.dueOn || a.name.localeCompare(b.name));
  return result;
};

const getIncomeEnd = (input: LookaheadInput): DateOnly | null => {
  const last = input.days.at(-1);
  if (!last) return null;
  const isOver = input.horizon - last.on > INCOME_END_GAP_DAYS * DAY_MS;
  return isOver ? last.on : null;
};

interface LookaheadWalk {
  carry: LookaheadCarry;
  shorts: Extract<LookaheadProblem, { kind: 'short' }>[];
  shortDays: Lookahead['shortDays'];
  steps: Lookahead['steps'];
}

const walkDay = (
  input: LookaheadInput,
  acc: LookaheadWalk,
  day: ComingDay,
  index: number,
): LookaheadWalk => {
  const { days } = input;
  const carry = payPassedCosts(input, acc.carry, day.on);
  const result = input.draftOf(day, carry);
  if (!result) return { ...acc, carry };
  const nextOn = days[index + 1]?.on ?? input.horizon + DAY_MS;
  const isShort = result.draft.lines.some(
    (line) => line.pairing === null && line.shortBy > 0,
  );
  return {
    carry: nextCarry(carry, day, result.draft),
    shorts: [...acc.shorts, ...findShorts(day, nextOn, result)],
    shortDays: isShort
      ? [
          ...acc.shortDays,
          { dayKey: day.dayKey, on: day.on, draft: result.draft },
        ]
      : acc.shortDays,
    steps: [
      ...acc.steps,
      {
        dayKey: day.dayKey,
        on: day.on,
        moneyCents: result.draft.moneyCents,
        freeCents: result.draft.freeToSpend.cents,
        lines: result.draft.lines.map(({ itemId, cents, shortBy }) => ({
          itemId,
          cents,
          shortBy,
        })),
      },
    ],
  };
};

export function runNow<T>(steps: Generator<void, T>): T {
  const step = steps.next();
  return step.done ? step.value : runNow(steps);
}

/**
 * Walks the coming income days in order, each drafted as if the days before it were confirmed as
 * drafted and nothing was spent, and says how far the plan holds and what stops it. Pure: the draft
 * for a day comes from the caller.
 */
export function* lookaheadSteps(
  input: LookaheadInput,
): Generator<void, Lookahead> {
  const { days } = input;
  const state: { walked: LookaheadWalk } = {
    walked: { carry: EMPTY_CARRY, shorts: [], shortDays: [], steps: [] },
  };
  for (const [index, day] of days.entries()) {
    state.walked = walkDay(input, state.walked, day, index);
    yield;
  }
  const { walked } = state;
  const problems = sortProblems([
    ...findNoIncome(input, walked.carry.funded),
    ...walked.shorts,
  ]);
  const incomeEndsOn = getIncomeEnd(input);
  const first = problems[0] ?? null;
  const getThrough = (): DateOnly | null => {
    if (!first) return incomeEndsOn ?? input.horizon;
    if (first.kind === 'noIncome') {
      const day = addUtcDays(first.on, -1);
      return day >= input.today ? day : null;
    }
    const before = days.filter((entry) => entry.on < first.on).at(-1);
    return before?.on ?? null;
  };
  const result: Lookahead = {
    hasBills: input.bills.length > 0,
    holdsThrough: getThrough(),
    problems,
    shortByDay: Object.fromEntries(
      problems
        .filter(
          (problem): problem is Extract<LookaheadProblem, { kind: 'short' }> =>
            problem.kind === 'short',
        )
        .reverse()
        .map((short) => [short.dayKey, short]),
    ),
    firstShortDay: walked.shortDays[0] ?? null,
    shortDays: walked.shortDays,
    incomeEndsOn,
    due: findDue(input),
    dueCosts: findDueCosts(input),
    undated: input.bills
      .filter((bill) => bill.isUndated)
      .map((bill) => ({ billId: bill.id, name: bill.name })),
    horizonShort: findHorizonShort(
      input,
      walked.steps,
      problems,
      payPassedCosts(input, walked.carry, input.horizon + DAY_MS).short,
    ),
    steps: walked.steps,
  };
  return result;
}

export const lookahead = (input: LookaheadInput): Lookahead =>
  runNow(lookaheadSteps(input));

/** The first walked income day that gives an item money, with what all its parts get that day (`isAsked` counts what it asks for, given or not); null when none in the walked stretch does. */
export function getNextFill(
  steps: Lookahead['steps'],
  itemId: string,
  isAsked = false,
) {
  const fills = steps.map((step) => ({
    dayKey: step.dayKey,
    on: step.on,
    cents: step.lines
      .filter((line) => line.itemId === itemId)
      .reduce(
        (sum, line) => sum + line.cents + (isAsked ? line.shortBy : 0),
        0,
      ),
  }));
  return fills.find((fill) => fill.cents > 0) ?? null;
}

export interface StanceCushion {
  cents: Cents;
  sourceCount: number;
  billCount: number;
}

/**
 * What the plan's stance holds back over the next `CUSHION_DAYS`: for every range in play, the
 * difference between the figure the stance plans and the middle of the range. Null when the stance
 * holds nothing back (middle, optimistic or no ranges).
 */
export function getStanceCushion(
  planStance: Stance,
  today: DateOnly,
  days: readonly Pick<
    ComingDay,
    | 'on'
    | 'sourceId'
    | 'payLineId'
    | 'amount'
    | 'stanceOverride'
    | 'carriesNoShares'
  >[],
  payments: Readonly<Record<string, BillPayment[]>>,
): StanceCushion | null {
  const end = today + CUSHION_DAYS * DAY_MS;
  const middleOf = (range: MoneyRange) =>
    Math.floor((range.lowCents + range.highCents) / 2);
  const incomes = days
    .filter((day) => day.on <= end && day.carriesNoShares !== true)
    .map((day) => {
      const stance = effectiveStance(planStance, day.stanceOverride);
      return {
        key: day.sourceId ?? day.payLineId,
        cents: middleOf(day.amount) - pick(stance, day.amount, 'income'),
      };
    })
    .filter((entry) => entry.cents > 0);
  const bills = Object.entries(payments)
    .flatMap(([billId, list]) =>
      list
        .filter(
          (payment) =>
            payment.paid === null &&
            payment.ranged !== null &&
            payment.payOn >= today &&
            payment.payOn <= end,
        )
        .map((payment) => ({
          key: billId,
          cents:
            payment.totalCents -
            middleOf(payment.ranged?.range ?? { lowCents: 0, highCents: 0 }),
        })),
    )
    .filter((entry) => entry.cents > 0);
  const cents = [...incomes, ...bills].reduce((sum, e) => sum + e.cents, 0);
  if (cents <= 0) return null;
  const result: StanceCushion = {
    cents,
    sourceCount: new Set(incomes.map((entry) => entry.key)).size,
    billCount: new Set(bills.map((entry) => entry.key)).size,
  };
  return result;
}
