import { getFreeToSpendFigure } from '@apps/runway/engine/balances';
import { getMinimumDue } from '@apps/runway/engine/cards';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import type { BillPayment } from '@apps/runway/engine/demands';
import { getLineTitle } from '@apps/runway/engine/differences';
import { isSavingFor, type Pace } from '@apps/runway/engine/pace';
import { getCostNameKey } from '@apps/runway/engine/parts';
import {
  getCardPendingCents,
  getCardToPayCents,
  toPostedByCard,
} from '@apps/runway/store/selectors/cardPendingSelectors';
import type {
  GoalSealed,
  OpenAccount,
  OpenCard,
  RecordLine,
} from '@apps/runway/types';
import { getAccountFreshness } from '@apps/runway/utils/bankFreshness';
import {
  describeCardsOwed,
  getCardDueNow,
  getCardNameWithLastFour,
  getMinimumDueOn,
  isCardDueSoon,
} from '@apps/runway/utils/cardText';
import { splitFixes, type BillShort } from '@apps/runway/utils/homeCards';
import { getHomeHorizonShort } from '@apps/runway/utils/lookaheadText';

import type {
  AskAccount,
  AskBill,
  AskCard,
  AskEnvelope,
  AskFacts,
  AskGoal,
  AskProblem,
} from './types';

export const toAskCard = ({
  card,
  allCards,
  reserveCents,
  pendingByCard,
  statement,
  moves,
  startDate,
  bankDue,
  today,
  nextStep = null,
  moveCents = 0,
  moveTo = null,
  bankName = null,
}: {
  card: OpenCard;
  allCards: readonly OpenCard[];
  reserveCents: number;
  pendingByCard: Readonly<Record<string, number>>;
  statement: Parameters<typeof getMinimumDue>[0];
  moves: Parameters<typeof getCardDueNow>[2];
  startDate: number;
  bankDue: Parameters<typeof getCardDueNow>[5];
  today: number;
  nextStep?: AskCard['nextStep'];
  moveCents?: number;
  moveTo?: string | null;
  bankName?: string | null;
}): AskCard => {
  const due = getCardDueNow(
    card,
    { [card.id]: reserveCents },
    moves,
    today,
    startDate,
    bankDue,
  );
  const pending = getCardPendingCents(pendingByCard, card.id, reserveCents);
  const dueOn = getMinimumDueOn(card, due, today);
  return {
    id: card.id,
    name: getCardNameWithLastFour(card, allCards),
    owedCents: getCardToPayCents(reserveCents, pending),
    pendingCents: pending,
    paidAheadCents: Math.max(0, -reserveCents),
    nextStep,
    bankName,
    moveCents,
    moveTo,
    dueOn,
    minimumCents: getMinimumDue(statement, dueOn),
    isDueSoon: isCardDueSoon(card, reserveCents, today, due),
    isPastDue: due?.isPastDue ?? false,
  };
};

/** `payment` and `cover` are the standing the bill's row reads. */
export const toAskBill = ({
  id,
  name,
  amount,
  payment,
  cover,
  isAutopay,
  isOverdue,
}: {
  id: string;
  name: string;
  amount: { lowCents: number; highCents: number };
  payment: BillPayment;
  cover: { coveredCents: number; shortCents: number } | null;
  isAutopay: boolean;
  isOverdue: boolean;
}): AskBill => {
  const isPaid = payment.paid !== null;
  const isRanged = amount.lowCents !== amount.highCents;
  const hasNoPay = payment.parts.every((part) => part.cents <= 0);
  return {
    id,
    name,
    dueOn: payment.dueOn,
    lowCents: isRanged ? amount.lowCents : payment.totalCents,
    highCents: isRanged ? amount.highCents : payment.totalCents,
    setAsideCents: payment.fundedCents,
    isSetAsideInFull:
      payment.totalCents > 0 && payment.fundedCents >= payment.totalCents,
    shortCents: isPaid ? 0 : (cover?.shortCents ?? 0),
    isCoveredByFree: (cover?.coveredCents ?? 0) > 0 && hasNoPay,
    isAutopay,
    isPaid,
    isOverdue,
  };
};

export const toAskGoal = ({
  id,
  goal,
  pace,
  heldCents,
}: {
  id: string;
  goal: GoalSealed;
  pace: Pace;
  heldCents: number;
}): AskGoal => {
  const getState = () => {
    if (pace.isComplete) return 'done';
    if (!isSavingFor(goal)) return 'idle';
    return pace.state === 'behind' ? 'behind' : null;
  };
  return {
    id,
    name: goal.name,
    savedCents: Math.min(Math.max(0, heldCents), goal.targetCents),
    targetCents: goal.targetCents,
    targetOn: pace.targetDate,
    state: getState(),
    reachedOn: pace.reachedOn?.on ?? null,
  };
};

export const toAskAccount = (
  account: Pick<OpenAccount, 'id' | 'name' | 'balanceCents' | 'balanceOn'>,
  bank: Parameters<typeof getAccountFreshness>[1],
  isNotShared: boolean,
  now: number,
): AskAccount => ({
  id: account.id,
  name: account.name,
  balanceCents: account.balanceCents,
  freshness: getAccountFreshness(account, bank, isNotShared, now).text,
});

const toCoverKey = (line: { itemId: string; costId?: string | null }) =>
  line.costId ? getCostNameKey(line.itemId, line.costId) : line.itemId;

/** The names a day's own page gives its lines, one for each cost of an event. */
export const listLineNames = (lines: readonly RecordLine[]) =>
  lines.map((line) => ({
    id: toCoverKey(line),
    name: getLineTitle(line) || 'Bill',
  }));

/** The names of each event's costs, for lines that have no record yet. */
export const listCostNames = (
  events: readonly {
    item: { id: string };
    version: { payload: { costs: readonly { id: string; name: string }[] } };
  }[],
) =>
  events.flatMap(({ item, version }) =>
    version.payload.costs.map((cost) => ({
      id: getCostNameKey(item.id, cost.id),
      name: cost.name,
    })),
  );

/** What a pay sets aside, one line a thing or event cost in the order first met; money that only pays Free to Spend back is left out. */
export const listPayCovers = (
  lines: readonly {
    itemId: string;
    costId?: string | null;
    cents: number;
    repaysFree?: boolean;
  }[],
  named: readonly { id: string; name: string }[],
) => {
  const totals = lines
    .filter((line) => line.cents > 0 && !line.repaysFree)
    .reduce<Map<string, { itemId: string; cents: number }>>((sums, line) => {
      const key = toCoverKey(line);
      return sums.set(key, {
        itemId: line.itemId,
        cents: (sums.get(key)?.cents ?? 0) + line.cents,
      });
    }, new Map());
  return [...totals].flatMap(([key, { itemId, cents }]) => {
    // A cost with no name of its own goes by its event's.
    const item =
      named.find((entry) => entry.id === key && entry.name !== '') ??
      named.find((entry) => entry.id === itemId);
    return item ? [{ name: item.name, cents }] : [];
  });
};

/** What Home names as short, one line a thing, soonest first. */
export const listProblems = (
  lookahead: Lookahead,
  billShorts: readonly BillShort[],
  dueBills: Lookahead['due'],
  today: number,
): AskProblem[] => {
  const fixes = splitFixes({
    problems: lookahead.problems,
    billShorts,
    dueBills,
  });
  const dueShorts = billShorts.filter((short) =>
    dueBills.some(
      (bill) => bill.billId === short.itemId && bill.dueOn === short.dueOn,
    ),
  );
  const toBill = (short: BillShort) => ({
    name: short.name,
    shortCents: short.shortCents,
    on: short.dueOn,
    hasNoIncome: false,
    isLate: short.late !== null,
  });
  return [
    ...dueShorts.map(toBill),
    ...fixes.shorts
      .filter((short) => !dueShorts.some((due) => due.itemId === short.itemId))
      .map((short) => ({
        name: short.name,
        shortCents: short.firstShortBy,
        on: short.firstOn,
        hasNoIncome: false,
        isLate: false,
      })),
    ...fixes.billShorts.map(toBill),
    ...lookahead.problems.flatMap((problem) =>
      problem.kind === 'short' ||
      billShorts.some(({ itemId }) => itemId === problem.billId)
        ? []
        : [
            {
              name: problem.name,
              shortCents: problem.shortBy,
              on: problem.on,
              hasNoIncome:
                problem.kind === 'noIncome' && problem.reason === 'noIncome',
              isLate: false,
            },
          ],
    ),
    ...getHomeHorizonShort(lookahead, today).map((short) => ({
      name: short.name,
      shortCents: short.shortCents,
      on: short.dueOn,
      hasNoIncome: false,
      isLate: false,
    })),
  ]
    .sort((a, b) => a.on - b.on)
    .filter(
      (problem, index, all) =>
        all.findIndex((other) => other.name === problem.name) === index,
    );
};

export const toAskMoney = (
  balances: Parameters<typeof getFreeToSpendFigure>[0] & {
    freeToSpendCents: number;
    moneyOnHandCents: number;
    assignedToEnvelopesCents: number;
    assignedToGoalsCents: number;
    assignedToHorizonCents: number;
    assignedToBillsCents: number;
    assignedToCardsCents: number;
  },
) => {
  const isKnown = getFreeToSpendFigure(balances).kind !== 'unknown';
  return {
    freeCents: isKnown ? balances.freeToSpendCents : null,
    allCents: isKnown ? balances.moneyOnHandCents : null,
    madeOf: isKnown
      ? ([
          { id: 'envelopes', cents: balances.assignedToEnvelopesCents },
          { id: 'goals', cents: balances.assignedToGoalsCents },
          { id: 'horizon', cents: balances.assignedToHorizonCents },
          { id: 'bills', cents: balances.assignedToBillsCents },
          { id: 'cards', cents: balances.assignedToCardsCents },
        ] satisfies AskFacts['madeOf'])
      : null,
  };
};

export const toAskEnvelope = ({
  id,
  name,
  priority,
  heldCents,
  fill,
}: {
  id: string;
  name: string;
  priority: AskEnvelope['priority'];
  heldCents: number;
  fill: { on: number; cents: number } | null;
}): AskEnvelope => ({
  id,
  name,
  cents: heldCents,
  priority,
  nextFillOn: fill?.on ?? null,
  nextFillCents: fill?.cents ?? null,
});

/** The line Home's cards section leads with. */
export const toCardsOwedLine = (
  cards: readonly OpenCard[],
  reserveByCard: Readonly<Record<string, number>>,
  pendingByCard: Readonly<Record<string, number>>,
) =>
  describeCardsOwed(cards, toPostedByCard(reserveByCard, pendingByCard), false);
