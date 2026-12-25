import { shallowEqual } from 'react-redux';

import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { getFreeToSpendFigure } from '@apps/runway/engine/balances';
import { DAY_MS, todayAsUtcDate } from '@apps/runway/engine/dates';
import { getNextFill, type Lookahead } from '@apps/runway/engine/lookahead';
import {
  getListedCards,
  getLinkedStatement,
} from '@apps/runway/engine/moveTick';
import { effectiveStance, pick } from '@apps/runway/engine/stance';
import { useNotSharedFixes } from '@apps/runway/hooks/useNotSharedFixes';
import { useNoticeWarnings } from '@apps/runway/hooks/useBankNotices';
import { useDueCards } from '@apps/runway/hooks/useDueCards';
import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import { useBillShorts } from '@apps/runway/hooks/useBillShorts';
import { useCanLinkBank } from '@apps/runway/hooks/useCanLinkBank';
import { useDueBillEntries } from '@apps/runway/hooks/useDueBillEntries';
import { useFreeDraw } from '@apps/runway/hooks/useFreeDraw';
import { useGoalPaces } from '@apps/runway/hooks/useGoalPaces';
import {
  selectBalances,
  selectDrawnBankBacking,
} from '@apps/runway/store/selectors/billCoverSelectors';
import { selectCardMoveRows } from '@apps/runway/store/selectors/waitingMoveSelectors';
import { selectCardNextStep } from '@apps/runway/store/selectors/cardNextStepSelectors';
import { selectPendingByCard } from '@apps/runway/store/selectors/cardPendingSelectors';
import {
  selectBankDueByCard,
  selectCardsWithBankDue,
} from '@apps/runway/store/selectors/cardStatementSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectAllCards,
  selectAllHorizonItems,
  selectBillPayments,
  selectBills,
  selectCostPayments,
  selectDraft,
  selectEnvelopes,
  selectHeldByItem,
  selectIsLedgerReady,
  selectIsPlanItemsLoaded,
  selectLinkedDeposit,
  selectListedDays,
  selectNeedsHomeSections,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import { isNotShared } from '@apps/runway/utils/bankSharing';
import { getPaymentStanding } from '@apps/runway/utils/billFill';
import { getAccountMoveName } from '@apps/runway/utils/accountText';
import { getCardDueNow } from '@apps/runway/utils/cardText';
import { getOpenCardMoves } from '@apps/runway/utils/cardMoveRecords';
import { countNeedsHome } from '@apps/runway/utils/homeCards';
import { isAnythingLate } from '@apps/runway/utils/lookaheadText';

import {
  listCostNames,
  listPayCovers,
  toAskAccount,
  toAskBill,
  toAskCard,
  toAskEnvelope,
  toAskGoal,
  toAskMoney,
  toCardsOwedLine,
  listProblems,
} from './factBuilders';
import { BILL_DAYS } from './standing';
import { toAskSince } from './since';
import { toRecapMovements } from '@apps/runway/recap/movements';
import type { AskFacts, AskSince } from './types';
import type { RecapFigures } from '@apps/runway/recap/types';

const PAYS = 3;

const toSeenDay = (at: number | null) =>
  at === null ? null : todayAsUtcDate(at);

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
  accounts: 'selectAccounts, accountBalances, getAccountFreshness',
  pays: 'selectListedDays, selectStance, selectDraft lines, lookahead steps',
  bills: 'selectBills, selectBillPayments, getPaymentStanding',
  envelopes: 'selectEnvelopes, selectBalances.assignedByItem, getNextFill',
  goals: 'useGoalPaces, selectHeldByItem',
  cards: 'getListedCards, getCardDueNow, getMinimumDueOn, selectCardNextStep',
  cardsOwedLine: 'describeCardsOwed',
  problems: 'splitFixes over useBillShorts and useDeferredLookahead',
  isLate: 'isAnythingLate',
  costs: 'selectCostPayments, lookahead.dueCosts',
  missedPays: 'selectListedDays, overdue or not arrived',
  otherFixes: 'useNotSharedFixes, useNoticeWarnings, lookahead.undated',
  ends: 'selectBills endedAt',
  since: 'buildRecap over the last recap snapshot',
  unread: 'useNotSharedFixes, links that need signing in, lastSyncAt',
  drawnNames: 'useFreeDraw',
  needsHomeCount: 'selectNeedsHomeSections',
  day: 'useAskDay, from selectDraft',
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
  const nextLines = useAppSelector((state) =>
    nextDayKey === undefined
      ? null
      : (selectDraft(state, nextDayKey, today)?.draft.lines ?? null),
  );
  const selectedHorizon = useAppSelector((state) =>
    selectAllHorizonItems(state, today),
  );
  const heldByItem = useAppSelector(selectHeldByItem);
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goalPaces = useGoalPaces(today);
  const allCards = useAppSelector(selectAllCards);
  const bankCards = useAppSelector(selectCardsWithBankDue);
  const bankDue = useAppSelector(selectBankDueByCard);
  const pendingByCard = useAppSelector(selectPendingByCard);
  const needsHome = useAppSelector((state) =>
    selectNeedsHomeSections(state, today),
  );
  const canLink = useCanLinkBank();
  const cardMoveRows = useAppSelector(selectCardMoveRows);
  const costPayments = useAppSelector((state) =>
    selectCostPayments(state, today),
  );
  const { listedDueCards } = useDueCards(today);
  const notShared = useNotSharedFixes();
  const notices = useNoticeWarnings();
  // A string, so the store's answer compares equal until it really changes.
  const bankShown = useAppSelector((state) =>
    selectListedDays(state, today)
      .open.filter((day) => selectLinkedDeposit(state, day.dayKey) !== null)
      .map((day) => day.dayKey)
      .join(),
  ).split(',');

  const figure = getFreeToSpendFigure(balances);
  const money = toAskMoney(balances);
  const isTracking = level !== 'plan';
  const listedCards = isTracking
    ? getListedCards(allCards, balances.reserveByCard)
    : [];

  const named = [
    ...[...bills, ...envelopes, ...selectedHorizon].map(
      ({ item, version }) => ({
        id: item.id,
        name: version.payload.name,
      }),
    ),
    ...goalPaces.map(({ item, payload }) => ({
      id: item.id,
      name: payload.name,
    })),
    ...listCostNames(selectedHorizon),
  ];
  // The next pay is read as its own page lists it.
  const getCovers = (
    dayKey: string,
    stepLines: Parameters<typeof listPayCovers>[0] | null,
  ) => {
    const lines =
      dayKey === nextDayKey && nextLines !== null ? nextLines : stepLines;
    return lines === null ? null : listPayCovers(lines, named);
  };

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
        covers: getCovers(day.dayKey, step?.lines ?? null),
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
      const standing = fillFacts.isReady
        ? getPaymentStanding(item.id, payment, fillFacts)
        : { payment, cover: null };
      return [
        toAskBill({
          id: item.id,
          name: version.payload.name,
          amount: version.payload.amount,
          payment: standing.payment,
          cover: standing.cover,
          isAutopay: isTracking && version.payload.paysItself === true,
          isOverdue,
        }),
      ];
    }),
  );

  const dueCards = listedCards.map((typed) => {
    const card = bankCards.find((entry) => entry.id === typed.id) ?? typed;
    const due = getCardDueNow(
      card,
      balances.reserveByCard,
      runway.moves,
      today,
      runway.plan?.startDate ?? 0,
      bankDue,
    );
    return { card, dueOn: due?.dueOn ?? null };
  });
  const nextSteps = useAppSelector(
    (state) =>
      dueCards.map(({ card, dueOn }) =>
        selectCardNextStep(state, card.id, dueOn, canLink),
      ),
    shallowEqual,
  );
  const cards = dueCards.map(({ card, dueOn }, index) => {
    const open = getOpenCardMoves(cardMoveRows, card.id, dueOn);
    const targets = [...new Set(open.map((row) => row.toAccountId))];
    const target = accounts.find((entry) => entry.id === targets[0]);
    return toAskCard({
      card,
      allCards,
      reserveCents: balances.reserveByCard[card.id] ?? 0,
      pendingByCard,
      statement: getLinkedStatement(runway, card),
      moves: runway.moves,
      startDate: runway.plan?.startDate ?? 0,
      bankDue,
      today,
      nextStep: nextSteps[index],
      bankName:
        runway.links.find((link) => link.id === card.linkId)?.institutionName ||
        null,
      moveCents: open.reduce((sum, row) => sum + row.cents, 0),
      moveTo:
        targets.length === 1 && target
          ? getAccountMoveName(target, accounts)
          : null,
    });
  });

  const overdueCostIds = new Set(
    (lookahead?.dueCosts ?? [])
      .filter((entry) => entry.isOverdue)
      .map((entry) => `${entry.costId}:${entry.dueOn}`),
  );
  const costs = selectedHorizon.flatMap(({ item, version }) =>
    version.payload.costs
      .filter((cost) => !cost.isOutside && !cost.hasNoDate)
      .flatMap((cost) =>
        (costPayments[item.id] ?? []).flatMap((payment) => {
          if (payment.costId !== cost.id || payment.paid !== null) return [];
          const isOverdue = overdueCostIds.has(`${cost.id}:${payment.dueOn}`);
          const isAhead =
            payment.dueOn >= today &&
            payment.dueOn <= today + BILL_DAYS * DAY_MS;
          if (!isAhead && !isOverdue) return [];
          return [
            {
              id: cost.id,
              itemId: item.id,
              name: cost.name,
              dueOn: payment.dueOn,
              cents: payment.totalCents,
              isOverdue,
            },
          ];
        }),
      ),
  );
  const missedPays = listedDays.open
    .filter((day) => day.status === 'notArrived' || day.isOverdue)
    .map((day) => {
      const getState = () => {
        if (day.status === 'notArrived') return 'notArrived' as const;
        return bankShown.includes(day.dayKey)
          ? ('atBank' as const)
          : ('unconfirmed' as const);
      };
      return {
        dayKey: day.dayKey,
        name: day.sourceName ?? day.payLineName,
        on: day.on,
        state: getState(),
      };
    });
  // Past due is read from the same list Home's cards are built from.
  const askCards = cards.map((card) => {
    const past = listedDueCards.find(
      (due) => due.cardId === card.id && due.isPastDue,
    );
    return past ? { ...card, isPastDue: true, dueOn: past.dueOn } : card;
  });

  const facts: AskFacts = {
    level,
    today,
    freeCents: money.freeCents,
    isFromBank: isBacked,
    allCents: money.allCents,
    madeOf: money.madeOf,
    accounts: accounts.map((account) => {
      const bank =
        account.linkId === null
          ? null
          : (runway.accountBalances.find((entry) => entry.id === account.id) ??
            null);
      return toAskAccount(
        account,
        bank,
        isNotShared(
          runway.bankSharing[account.id],
          account.linkId,
          runway.links.find((link) => link.id === account.linkId),
        ),
        now,
      );
    }),
    pays,
    bills: billFacts,
    envelopes: envelopes.map(({ item, version }) => {
      return toAskEnvelope({
        id: item.id,
        name: version.payload.name,
        priority: version.payload.priority,
        heldCents: balances.assignedByItem[item.id] ?? 0,
        fill: lookahead ? getNextFill(lookahead.steps, item.id) : null,
      });
    }),
    goals: goalPaces.map(({ item, payload, pace }) =>
      toAskGoal({
        id: item.id,
        goal: payload,
        pace,
        heldCents: heldByItem[item.id] ?? 0,
      }),
    ),
    cards: askCards,
    cardsOwedLine: isTracking
      ? toCardsOwedLine(listedCards, balances.reserveByCard, pendingByCard)
      : null,
    problems:
      lookahead === null
        ? null
        : listProblems(lookahead, billShorts, dueEntries, today),
    isLate: isAnythingLate(lookahead),
    costs,
    missedPays,
    otherFixes:
      notShared.length + notices.length + (lookahead?.undated.length ?? 0),
    ends: bills.flatMap(({ item, version }) =>
      item.endedAt === null
        ? []
        : [{ id: item.id, name: version.payload.name, endsOn: item.endedAt }],
    ),
    since: () => null,
    unread: [
      ...notShared.map(({ id, name }) => ({
        id,
        name,
        since: toSeenDay(runway.bankSharing[id]?.stoppedAt ?? null),
      })),
      ...[...accounts, ...listedCards].flatMap(({ id, linkId, name }) => {
        const link = runway.links.find((entry) => entry.id === linkId);
        return link?.status === 'needsAttention'
          ? [{ id, name: name ?? '', since: toSeenDay(link.lastSyncAt) }]
          : [];
      }),
    ],
    drawnNames:
      figure.kind === 'amount' && figure.cents > 0
        ? freeDraw.total.flatMap(({ names }) => names)
        : [],
    needsHomeCount: isTracking ? countNeedsHome(needsHome) : 0,
    day: null,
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

  const readSince = () =>
    toAskSince({
      now,
      figures: recapFigures,
      snapshots: runway.plan?.recapSnapshots ?? [],
      purchases: runway.purchases,
      movements: toRecapMovements(
        runway.moves,
        runway.records,
        runway.days,
        runway.versions,
      ),
      loadedFrom: runway.purchasesFrom,
      level,
    });
  const kept: { since?: AskSince | null } = {};
  const since = () => {
    if (kept.since === undefined) kept.since = readSince();
    return kept.since;
  };

  return {
    facts: { ...facts, since },
    recapFigures,
    lookahead,
    isLoaded: isLedgerReady && isItemsLoaded && lookahead !== null,
    sources: SOURCES,
  };
}
