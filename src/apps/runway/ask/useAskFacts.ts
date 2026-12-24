import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { ACCOUNT_WORDS } from '@apps/runway/constants';
import { getFreeToSpendFigure } from '@apps/runway/engine/balances';
import { DAY_MS, todayAsUtcDate } from '@apps/runway/engine/dates';
import { getNextFill } from '@apps/runway/engine/lookahead';
import {
  getListedCards,
  getLinkedStatement,
} from '@apps/runway/engine/moveTick';
import { getMinimumDue } from '@apps/runway/engine/cards';
import { effectiveStance, pick } from '@apps/runway/engine/stance';
import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import { useBillShorts } from '@apps/runway/hooks/useBillShorts';
import { useDueBillEntries } from '@apps/runway/hooks/useDueBillEntries';
import { useFreeDraw } from '@apps/runway/hooks/useFreeDraw';
import { useGoalPaces } from '@apps/runway/hooks/useGoalPaces';
import {
  selectBalances,
  selectBillCover,
  selectDrawnBankBacking,
} from '@apps/runway/store/selectors/billCoverSelectors';
import {
  getCardPendingCents,
  selectPendingByCard,
  toPostedByCard,
} from '@apps/runway/store/selectors/cardPendingSelectors';
import {
  selectBankDueByCard,
  selectCardsWithBankDue,
} from '@apps/runway/store/selectors/cardStatementSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectAllCards,
  selectBillPayments,
  selectBills,
  selectDraft,
  selectEnvelopes,
  selectIsLedgerReady,
  selectIsPlanItemsLoaded,
  selectListedDays,
  selectNeedsHomeSections,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import { describeBankFacts } from '@apps/runway/utils/bankFreshness';
import {
  describeCardsOwed,
  getCardDueNow,
  getCardNameWithLastFour,
  getMinimumDueOn,
  isCardDueSoon,
} from '@apps/runway/utils/cardText';
import { getPaymentShortCents } from '@apps/runway/utils/billFill';
import { splitFixes, type BillShort } from '@apps/runway/utils/homeCards';
import {
  getHomeHorizonShort,
  isAnythingLate,
} from '@apps/runway/utils/lookaheadText';
import type { Lookahead } from '@apps/runway/engine/lookahead';

import type { AskFacts, AskProblem } from './types';
import type { RecapFigures } from '@apps/runway/recap/types';

const BILL_DAYS = 45;
const PAYS = 3;

export interface AskFactsResult {
  facts: AskFacts;
  isLoaded: boolean;
  lookahead: Lookahead | null;
  /** The figures the morning recap shows and keeps for the next day. */
  recapFigures: RecapFigures;
  /** Where each fact was read from, for the debug view. */
  sources: Record<keyof AskFacts, string>;
}

const SOURCES: Record<keyof AskFacts, string> = {
  level: 'selectLevel',
  today: 'todayAsUtcDate',
  freeCents: 'selectBalances through getFreeToSpendFigure',
  isFromBank: 'selectDrawnBankBacking',
  allCents: 'selectBalances.moneyOnHandCents',
  madeOf: 'selectBalances.assignedTo*',
  accounts: 'selectAccounts, accountBalances, describeBankFacts',
  pays: 'selectListedDays, selectStance, useDeferredLookahead steps',
  bills: 'selectBills, selectBillPayments, getPaymentShortCents',
  envelopes: 'selectEnvelopes, selectBalances.assignedByItem, getNextFill',
  goals: 'useGoalPaces, selectBalances.assignedByItem',
  cards: 'getListedCards, getCardDueNow, getCardPendingCents',
  cardsOwedLine: 'describeCardsOwed',
  problems: 'splitFixes over useBillShorts and useDeferredLookahead',
  isLate: 'isAnythingLate',
  drawnNames: 'useFreeDraw',
  needsHomeCount: 'selectNeedsHomeSections',
};

/** What Home names as short, one line a thing, soonest first. */
const listProblems = (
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

export function useAskFacts(): AskFactsResult {
  const today = todayAsUtcDate();
  const now = useNow(60_000);
  const level = useAppSelector(selectLevel);
  const balances = useAppSelector(selectBalances);
  const isBacked = useAppSelector(selectDrawnBankBacking).isBacked;
  const isLedgerReady = useAppSelector(selectIsLedgerReady);
  const isItemsLoaded = useAppSelector(selectIsPlanItemsLoaded);
  const lookahead = useDeferredLookahead(today, isLedgerReady);
  const runway = useAppSelector((state) => state.runway);
  const accounts = useAppSelector(selectAccounts);
  const listedDays = useAppSelector((state) => selectListedDays(state, today));
  const stance = useAppSelector(selectStance);
  const bills = useAppSelector((state) => selectBills(state, today));
  const payments = useAppSelector((state) => selectBillPayments(state, today));
  const cover = useAppSelector(selectBillCover);
  const dueEntries = useDueBillEntries(lookahead, today);
  const billShorts = useBillShorts(today, lookahead, dueEntries);
  const fillFacts = useBillFillFacts(today, lookahead);
  const freeDraw = useFreeDraw(today);
  const nextDayKey = listedDays.open.find(
    (day) => !day.isOverdue && day.on >= today && day.status !== 'notArrived',
  )?.dayKey;
  // The figure the pay's own page leads with.
  const nextMoneyCents = useAppSelector((state) =>
    nextDayKey === undefined
      ? null
      : (selectDraft(state, nextDayKey, today)?.draft.moneyCents ?? null),
  );
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goalPaces = useGoalPaces(today);
  const allCards = useAppSelector(selectAllCards);
  const bankCards = useAppSelector(selectCardsWithBankDue);
  const bankDue = useAppSelector(selectBankDueByCard);
  const pendingByCard = useAppSelector(selectPendingByCard);
  const needsHome = useAppSelector((state) =>
    selectNeedsHomeSections(state, today),
  );

  const figure = getFreeToSpendFigure(balances);
  const isKnown = figure.kind !== 'unknown';
  const isTracking = level !== 'plan';
  const listedCards = isTracking
    ? getListedCards(allCards, balances.reserveByCard)
    : [];

  const pays = listedDays.open
    .filter(
      (day) => !day.isOverdue && day.on >= today && day.status !== 'notArrived',
    )
    .slice(0, PAYS)
    .map((day) => {
      const amountStance = effectiveStance(stance, day.stanceOverride);
      const step = lookahead?.steps.find(
        (entry) => entry.dayKey === day.dayKey,
      );
      const isRanged = day.amount.lowCents !== day.amount.highCents;
      const planned =
        day.dayKey === nextDayKey && nextMoneyCents !== null
          ? nextMoneyCents
          : pick(amountStance, day.amount, 'income');
      return {
        dayKey: day.dayKey,
        name: day.sourceName ?? day.payLineName,
        on: day.on,
        lowCents: isRanged ? day.amount.lowCents : planned,
        highCents: isRanged ? day.amount.highCents : planned,
        isConfirmed: false,
        covers:
          step === undefined
            ? null
            : step.lines.flatMap((line) => {
                const item = [
                  ...bills,
                  ...envelopes,
                  ...goalPaces.map((goal) => ({
                    item: goal.item,
                    version: { payload: goal.payload },
                  })),
                ].find((entry) => entry.item.id === line.itemId);
                return item && line.cents > 0
                  ? [{ name: item.version.payload.name, cents: line.cents }]
                  : [];
              }),
      };
    });

  const billFacts = bills.flatMap(({ item, version }) =>
    (payments[item.id] ?? []).flatMap((payment) => {
      // Put off or not, a payment past its day is still late.
      const isOverdue = (lookahead?.due ?? []).some(
        (entry) =>
          entry.billId === item.id &&
          payment.dueOn < today &&
          [entry.dueOn, ...(entry.laterDueOn ?? [])].includes(payment.dueOn),
      );
      const isAhead =
        payment.dueOn >= today && payment.dueOn <= today + BILL_DAYS * DAY_MS;
      if (!isAhead && !isOverdue) return [];
      const covered = cover.payments.find(
        (entry) => entry.billId === item.id && entry.dueOn === payment.dueOn,
      );
      const { lowCents, highCents } = version.payload.amount;
      const isRanged = lowCents !== highCents;
      return [
        {
          id: item.id,
          name: version.payload.name,
          dueOn: payment.dueOn,
          lowCents: isRanged ? lowCents : payment.totalCents,
          highCents: isRanged ? highCents : payment.totalCents,
          setAsideCents: payment.fundedCents,
          shortCents:
            payment.paid === null
              ? getPaymentShortCents(item.id, payment, fillFacts)
              : 0,
          isCoveredByFree: (covered?.coveredCents ?? 0) > 0,
          isAutopay: isTracking && version.payload.paysItself === true,
          isPaid: payment.paid !== null,
          isOverdue,
        },
      ];
    }),
  );

  const cards = listedCards.map((typed) => {
    const card = bankCards.find((entry) => entry.id === typed.id) ?? typed;
    const reserve = balances.reserveByCard[card.id] ?? 0;
    const due = getCardDueNow(
      card,
      { [card.id]: reserve },
      runway.moves,
      today,
      runway.plan?.startDate ?? 0,
      bankDue,
    );
    const pending = getCardPendingCents(pendingByCard, card.id, reserve);
    return {
      id: card.id,
      name: getCardNameWithLastFour(card, allCards),
      owedCents: Math.max(0, reserve - pending),
      dueOn: due?.dueOn ?? null,
      minimumCents: getMinimumDue(
        getLinkedStatement(runway, card),
        getMinimumDueOn(card, due, today),
      ),
      isDueSoon: isCardDueSoon(card, reserve, today, due),
      isPastDue: due?.isPastDue ?? false,
    };
  });

  const facts: AskFacts = {
    level,
    today,
    freeCents: isKnown ? balances.freeToSpendCents : null,
    isFromBank: isBacked,
    allCents: isKnown ? balances.moneyOnHandCents : null,
    madeOf: isKnown
      ? [
          { id: 'envelopes', cents: balances.assignedToEnvelopesCents },
          { id: 'goals', cents: balances.assignedToGoalsCents },
          { id: 'horizon', cents: balances.assignedToHorizonCents },
          { id: 'bills', cents: balances.assignedToBillsCents },
          { id: 'cards', cents: balances.assignedToCardsCents },
        ]
      : null,
    accounts: accounts.map((account) => {
      const bank =
        account.linkId === null
          ? undefined
          : runway.accountBalances.find((entry) => entry.id === account.id);
      const getFreshness = () => {
        if (bank) return describeBankFacts(bank, now).text || null;
        return account.balanceOn === null
          ? null
          : ACCOUNT_WORDS.balanceOn(formatDateOrdinalUTC(account.balanceOn));
      };
      return {
        id: account.id,
        name: account.name,
        balanceCents: account.balanceCents,
        freshness: getFreshness(),
      };
    }),
    pays,
    bills: billFacts,
    envelopes: envelopes.map(({ item, version }) => {
      const fill = lookahead ? getNextFill(lookahead.steps, item.id) : null;
      return {
        id: item.id,
        name: version.payload.name,
        cents: balances.assignedByItem[item.id] ?? 0,
        priority: version.payload.priority,
        nextFillOn: fill?.on ?? null,
        nextFillCents: fill?.cents ?? null,
      };
    }),
    goals: goalPaces.map(({ item, payload, pace, isSavingAhead }) => {
      const savedCents = Math.min(
        Math.max(0, balances.assignedByItem[item.id] ?? 0),
        payload.targetCents,
      );
      const getState = () => {
        if (pace.isComplete) return 'done';
        if (!isSavingAhead) return 'idle';
        return pace.state === 'behind' ? 'behind' : null;
      };
      return {
        id: item.id,
        name: payload.name,
        savedCents,
        targetCents: payload.targetCents,
        targetOn: pace.targetDate,
        state: getState(),
        reachedOn: pace.reachedOn?.on ?? null,
      };
    }),
    cards,
    cardsOwedLine: isTracking
      ? describeCardsOwed(
          listedCards,
          toPostedByCard(balances.reserveByCard, pendingByCard),
          false,
        )
      : null,
    problems:
      lookahead === null
        ? null
        : listProblems(lookahead, billShorts, dueEntries, today),
    isLate: isAnythingLate(lookahead),
    drawnNames:
      figure.kind === 'amount' && figure.cents > 0
        ? freeDraw.total.flatMap(({ names }) => names)
        : [],
    needsHomeCount: isTracking
      ? needsHome.moves.length +
        needsHome.moneyIn.length +
        needsHome.maybeTwice.length +
        needsHome.charges.length
      : 0,
  };

  const getNextPay = () => {
    const [first] = facts.pays;
    if (!first) return null;
    if (nextMoneyCents === null) return first;
    return { ...first, lowCents: nextMoneyCents, highCents: nextMoneyCents };
  };
  const recapFigures: RecapFigures = {
    freeCents: facts.freeCents,
    allCents: facts.allCents,
    nextPay: getNextPay(),
    holders: [
      ...facts.accounts.map(({ id, name, balanceCents }) => ({
        id,
        name,
        cents: balanceCents,
      })),
      ...facts.cards.map(({ id, name, owedCents }) => ({
        id,
        name,
        cents: owedCents,
      })),
    ],
    envelopes: facts.envelopes,
    paidBills: bills.flatMap(({ item, version }) =>
      (payments[item.id] ?? []).flatMap((payment) =>
        payment.paid === null
          ? []
          : [
              {
                key: `${item.id}:${payment.dueOn}`,
                name: version.payload.name,
                cents: payment.paid.amountCents,
                holderId:
                  payment.paid.cardId ?? version.payload.accountId ?? null,
              },
            ],
      ),
    ),
  };

  return {
    facts,
    recapFigures,
    lookahead,
    isLoaded: isLedgerReady && isItemsLoaded && lookahead !== null,
    sources: SOURCES,
  };
}
