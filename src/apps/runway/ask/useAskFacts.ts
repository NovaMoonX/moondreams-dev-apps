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
import { useDueBillEntries } from '@apps/runway/hooks/useDueBillEntries';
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

import type { AskFacts } from './types';
import type { RecapFigures } from '@apps/runway/recap/types';

const BILL_DAYS = 45;
const PAYS = 3;

export interface AskFactsResult {
  facts: AskFacts;
  isLoaded: boolean;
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
  bills: 'selectBills, selectBillPayments, selectBillCover, useDueBillEntries',
  envelopes: 'selectEnvelopes, selectBalances.assignedByItem, getNextFill',
  goals: 'useGoalPaces, selectBalances.assignedByItem',
  cards: 'getListedCards, getCardDueNow, getCardPendingCents',
  cardsOwedLine: 'describeCardsOwed',
  problems: 'useDeferredLookahead problems',
  needsHomeCount: 'selectNeedsHomeSections',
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
      const planned = pick(amountStance, day.amount, 'income');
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
      const isOverdue = dueEntries.some(
        (entry) =>
          entry.billId === item.id &&
          entry.dueOn === payment.dueOn &&
          entry.dueOn < today,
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
          shortCents: covered?.shortCents ?? 0,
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
        : lookahead.problems.map((problem) => ({
            name: problem.name,
            shortCents: problem.shortBy,
            on: problem.on,
            hasNoIncome:
              problem.kind === 'noIncome' && problem.reason === 'noIncome',
          })),
    needsHomeCount: isTracking
      ? needsHome.moves.length +
        needsHome.moneyIn.length +
        needsHome.maybeTwice.length +
        needsHome.charges.length
      : 0,
  };

  const recapFigures: RecapFigures = {
    freeCents: facts.freeCents,
    allCents: facts.allCents,
    nextPay: facts.pays[0] ?? null,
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
    isLoaded: isLedgerReady && isItemsLoaded && lookahead !== null,
    sources: SOURCES,
  };
}
