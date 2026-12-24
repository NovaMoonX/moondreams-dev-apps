import { useState, useSyncExternalStore } from 'react';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useLocalStoragePreference } from '@/hooks/useLocalStoragePreference';
import { useNow } from '@/hooks/useNow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import {
  listKeptSealedFormDrafts,
  subscribeKeptFormDrafts,
} from '@/lib/app/formDrafts';
import {
  CONFIRM_PROVIDER_NAMES,
  hasConfirmNotice,
} from '@/lib/emailForwarding/address';
import { isConfirmNoticeDue } from '@/lib/emailForwarding/confirmNotice';
import { auth } from '@/lib/firebase/config';
import { store, useAppDispatch, useAppSelector } from '@/store';
import { waitUntil } from '@/utils/waitUntil';
import { useCanLinkBank } from '@apps/runway/hooks/useCanLinkBank';
import {
  selectCardNextStep,
  type CardNextStep,
} from '@apps/runway/store/selectors/cardNextStepSelectors';
import {
  CARD_DUE_WARN_DAYS,
  DONE_FOR_YOU_DAYS,
  DRAFT_PICK_UP_KEYS,
  EMAIL_PURCHASES_GATE_ID,
  FORM_DRAFT_PREFIX,
  HOME_CARD_DISMISSED_KEYS,
  HOME_CARD_WORDS,
  LINK_WORDS,
} from '@apps/runway/constants';
import { getHalfDonePay } from '@apps/runway/utils/paydaySteps';
import { getMinimumDue, getDueCards } from '@apps/runway/engine/cards';
import { DAY_MS, todayAsUtcDate } from '@apps/runway/engine/dates';
import { getMissedPay } from '@apps/runway/utils/missedPay';
import {
  getLinkedEventId,
  getTargetDateSetOn,
  shouldNudgeHorizon,
} from '@apps/runway/engine/horizonGoal';
import { getListedCards } from '@apps/runway/engine/moveTick';
import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import { useBillShorts } from '@apps/runway/hooks/useBillShorts';
import { useCoverPlaces } from '@apps/runway/hooks/useCoverMoves';
import { useAutoChecks } from '@apps/runway/hooks/useAutoPay';
import { useComingUp } from '@apps/runway/hooks/useComingUp';
import {
  useNoticeWarnings,
  useSubscriptionTasks,
} from '@apps/runway/hooks/useBankNotices';
import { useDueBillEntries } from '@apps/runway/hooks/useDueBillEntries';
import { useDueCostRows } from '@apps/runway/hooks/useDueCostRows';
import {
  useEmailEvents,
  useEmailIntake,
  useEmailOverduePurchases,
  useIsEmailEventsLoaded,
} from '@apps/runway/hooks/useEmailPurchases';
import { useHoldsPrompt } from '@apps/runway/hooks/useHoldsPrompt';
import { useMainAccountAsk } from '@apps/runway/hooks/useMainAccountAsk';
import { useNotSharedFixes } from '@apps/runway/hooks/useNotSharedFixes';
import { getWaitingCardMoves } from '@apps/runway/hooks/useOpenCardMoves';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { setClosedCards } from '@apps/runway/store/actions/planActions';
import {
  holdClosedCards,
  releaseClosedCards,
} from '@apps/runway/store/runwaySlice';
import {
  selectBalances,
  selectBillCover,
  selectDrawnBankBacking,
} from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectCardMoveRows,
  selectCardMovesSaved,
  selectLandedMoveIds,
} from '@apps/runway/store/selectors/cardMoveSelectors';
import {
  selectBankDueByCard,
  selectCardsWithBankDue,
} from '@apps/runway/store/selectors/cardStatementSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  getCardPendingCents,
  getCardToPayCents,
  selectPendingByCard,
} from '@apps/runway/store/selectors/cardPendingSelectors';
import { selectHomeMoves } from '@apps/runway/store/selectors/moveSelectors';
import {
  selectAllCards,
  selectComingDays,
  selectAllHorizonItems,
  selectBills,
  selectConfirmedEver,
  selectClosedCardIds,
  selectEnvelopes,
  selectGoals,
  selectResolvedPlan,
  selectAccounts,
  selectHasEverHadIncome,
  selectHasIncome,
  selectIsAccountsLoaded,
  selectIsDaysLoaded,
  selectIsLedgerReady,
  selectIsMovesLoaded,
  selectIsPlanItemsLoaded,
  selectIsRecordsReady,
  selectLinkedDeposit,
  selectBillPayments,
  selectListedDays,
  selectNeedsHomeSections,
  selectRulesNeedingHome,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { GoalSealed } from '@apps/runway/types';
import {
  buildHomeCards,
  withClosedCards,
  withoutClosedCards,
  type HomeCardDraftKind,
} from '@apps/runway/utils/homeCards';
import { getCardName, getMinimumDueOn } from '@apps/runway/utils/cardText';
import { getLinkedStatement } from '@apps/runway/engine/moveTick';
import {
  getHomeHorizonShort,
  getLateBills,
} from '@apps/runway/utils/lookaheadText';
import { useSkippedPicks } from '@apps/runway/hooks/useSkippedPicks';
import { parseSetupAnswers } from '@apps/runway/utils/setupAnswers';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';

const HOLD_TIMEOUT_MS = 15_000;
const TRACK_DRAFTS: readonly HomeCardDraftKind[] = ['purchase', 'card'];
const AFTER_INCOME_DRAFTS: readonly HomeCardDraftKind[] = [
  'bill',
  'envelope',
  'goal',
  'card',
];
// One write at a time, so a close and its Undo land in the order they were tapped.
let writes: Promise<unknown> = Promise.resolve();
const queueWrite = (run: () => Promise<void>) => {
  const write = writes.then(run);
  writes = write.catch(() => undefined);
  return write;
};

/** Home's cards from what the screens already read, with closing and reopening one. */
export function useHomeCards() {
  const now = useNow(60_000);
  const today = todayAsUtcDate(now);
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const { addToast } = useToast();
  const dispatch = useAppDispatch();
  const { isHidden } = useValuesHidden();

  const plan = useAppSelector((state) => state.runway.plan);
  const skippedPicks = useSkippedPicks(today);
  const level = useAppSelector(selectLevel);
  const isLedgerReady = useAppSelector(selectIsLedgerReady);
  const isItemsLoaded = useAppSelector(selectIsPlanItemsLoaded);
  const isDaysLoaded = useAppSelector(selectIsDaysLoaded);
  const hasIncome = useAppSelector((state) => selectHasIncome(state, today));
  const hasEverHadIncome = useAppSelector(selectHasEverHadIncome);
  const lookahead = useDeferredLookahead(today, isLedgerReady);
  const balances = useAppSelector(selectBalances);
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const listed = useAppSelector((state) => selectListedDays(state, today));
  const billPayments = useAppSelector((state) =>
    selectBillPayments(state, today),
  );
  const bankShown = useAppSelector((state) =>
    selectListedDays(state, today)
      .open.filter((day) => selectLinkedDeposit(state, day.dayKey) !== null)
      .map((day) => day.dayKey)
      .join(),
  );

  const links = useAppSelector((state) => state.runway.links);
  const notShared = useNotSharedFixes();
  const notices = useNoticeWarnings();
  const dueBills = useDueBillEntries(lookahead, today);
  const dueCosts = useDueCostRows(lookahead, today);
  const { checks } = useAutoChecks();
  const subscriptionTasks = useSubscriptionTasks();

  const bankDueCards = useAppSelector(selectCardsWithBankDue);
  const bankDue = useAppSelector(selectBankDueByCard);
  const allCards = useAppSelector(selectAllCards);
  const moves = useAppSelector((state) => state.runway.moves);
  const homeMoves = useAppSelector((state) =>
    selectIsLedgerReady(state) ? selectHomeMoves(state, today) : null,
  );
  const moveRows = useAppSelector(selectCardMoveRows);
  const savedMoves = useAppSelector(selectCardMovesSaved);
  const landedMoves = useAppSelector(selectLandedMoveIds);

  const intake = useEmailIntake();
  const emailEvents = useEmailEvents();
  const isEmailEventsLoaded = useIsEmailEventsLoaded();
  const isEmailOpen = useIsGateOpen('runway', EMAIL_PURCHASES_GATE_ID);
  const overdueEmails = useEmailOverduePurchases();
  const needsHome = useAppSelector((state) =>
    selectNeedsHomeSections(state, today),
  );
  const purchases = useAppSelector((state) => state.runway.purchases);

  const doneForYou = useAppSelector((state) => state.runway.doneForYou);
  const isDoneLoaded = useAppSelector(
    (state) => state.runway.isDoneForYouLoaded,
  );
  const mainAsk = useMainAccountAsk();
  const holds = useHoldsPrompt();
  const rules = useAppSelector((state) => selectRulesNeedingHome(state, today));
  const bills = useAppSelector((state) => selectBills(state, today));
  const billCover = useAppSelector(selectBillCover);
  const billShorts = useBillShorts(today, lookahead, dueBills);
  const billFacts = useBillFillFacts(today, null);
  const hasSpare = useCoverPlaces(today, []).length > 0;
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const goalIds = new Set(goals.map(({ item }) => item.id));
  const accounts = useAppSelector((state) => selectAccounts(state));
  const namedPayAccountIds = useAppSelector((state) => {
    const open = new Set(selectAccounts(state).map((account) => account.id));
    return selectResolvedPlan(state, today)
      .flatMap((source) =>
        source.payLines.map((line) => line.version.payload.accountId ?? null),
      )
      .filter((id): id is string => id !== null && open.has(id))
      .join();
  });
  const events = useAppSelector((state) => selectAllHorizonItems(state, today));
  const versions = useAppSelector((state) => state.runway.versions);
  // One string, so the store's answer compares equal until a day is confirmed.
  const confirmedDays = useAppSelector((state) =>
    state.runway.days
      .filter((day) => day.status === 'confirmed')
      .map((day) => day.id)
      .join(),
  );
  const confirmedEver = useAppSelector(selectConfirmedEver);
  const backing = useAppSelector(selectDrawnBankBacking);
  const isBankReady = useAppSelector(
    (state) =>
      selectIsAccountsLoaded(state) &&
      selectIsMovesLoaded(state) &&
      selectIsRecordsReady(state),
  );
  const closedIds = useAppSelector(selectClosedCardIds);
  const [isPrioritiesDismissed] = useLocalStoragePreference(
    `${HOME_CARD_DISMISSED_KEYS.priorities}${uid}`,
    false,
  );
  const [isTrackDismissed] = useLocalStoragePreference(
    `${HOME_CARD_DISMISSED_KEYS.trackInvite}${uid}`,
    false,
  );
  // A string snapshot, so the store's answer compares equal until the kept set really changes.
  const keptDrafts = useSyncExternalStore(subscribeKeptFormDrafts, () =>
    uid === ''
      ? ''
      : listKeptSealedFormDrafts(uid, FORM_DRAFT_PREFIX).join('\n'),
  );
  const [closedMarks] = useState(() => new Map<string, string[]>());
  const comingUp = useComingUp(today, listed.confirmed, listed.open);

  const pendingByCard = useAppSelector(selectPendingByCard);
  const isTrack = level !== 'plan';
  const dueCards =
    isTrack && isLedgerReady
      ? getDueCards(
          getListedCards(bankDueCards, balances.reserveByCard),
          balances.reserveByCard,
          moves,
          today,
          CARD_DUE_WARN_DAYS,
          plan?.startDate ?? 0,
          bankDue,
        )
      : [];
  const shownDays = bankShown.split(',');
  // One string, so the store's answer compares equal until a minimum really changes.
  const minimums = useAppSelector((state) =>
    dueCards
      .map(
        (due) =>
          getMinimumDue(
            getLinkedStatement(state.runway, due.card),
            getMinimumDueOn(due.card, due, today),
          ) ?? '',
      )
      .join(),
  ).split(',');
  const canLink = useCanLinkBank();
  const nextSteps = useAppSelector((state) =>
    dueCards
      .map(
        (due) =>
          selectCardNextStep(state, due.card.id, due.dueOn, canLink) ?? '',
      )
      .join(),
  ).split(',');
  const paidDay = listed.confirmed.find(
    (day) => day.dayKey === homeMoves?.dayKey,
  );

  const getPayMoves = () => {
    if (homeMoves === null || paidDay === undefined) return null;
    const parts = homeMoves.moves.flatMap((move) => move.parts);
    const [first] = homeMoves.moves;
    return {
      dayKey: homeMoves.dayKey,
      on: paidDay.on,
      count: homeMoves.moves.length,
      cents: homeMoves.moves.reduce((sum, move) => sum + move.cents, 0),
      names: first.parts.map((part) => part.name),
      toName:
        accounts.find((account) => account.id === first.toAccountId)?.name ??
        null,
      isSavings: parts.every((part) => goalIds.has(part.itemId)),
    };
  };

  const getEmailConfirm = () => {
    const { confirm, forwardedAt } = intake;
    const isWaiting =
      isEmailOpen &&
      isTrack &&
      isEmailEventsLoaded &&
      confirm !== null &&
      confirm.autoConfirm !== 'confirmed' &&
      hasConfirmNotice(confirm) &&
      isConfirmNoticeDue(confirm, emailEvents, now, forwardedAt);
    if (!isWaiting) return null;
    const provider =
      confirm.provider === null
        ? null
        : CONFIRM_PROVIDER_NAMES[confirm.provider];
    return { provider, at: confirm.at };
  };

  const getDoneForYou = () => {
    const unseen = doneForYou
      .filter(
        (entry) =>
          entry.createdAt >= now - DONE_FOR_YOU_DAYS * DAY_MS &&
          entry.createdAt > (plan?.doneForYouSeenAt ?? 0),
      )
      .sort((a, b) => b.createdAt - a.createdAt);
    return isDoneLoaded && unseen.length > 0
      ? { latestId: unseen[0].id, count: unseen.length }
      : null;
  };

  const getHorizonNudge = () => {
    const asking = goals
      .filter(({ item, version }) => {
        const { targetDate } = version.payload;
        return shouldNudgeHorizon({
          targetDate,
          setOn:
            targetDate === null
              ? null
              : getTargetDateSetOn(
                  versions.flatMap((entry) =>
                    entry.itemId === item.id && entry.kind === 'goal'
                      ? [
                          {
                            effectiveFrom: entry.effectiveFrom,
                            targetDate: (entry.payload as GoalSealed)
                              .targetDate,
                          },
                        ]
                      : [],
                  ),
                  targetDate,
                ),
          today,
          isLinked:
            getLinkedEventId(
              item.id,
              events.map((event) => ({
                id: event.item.id,
                horizon: event.version.payload,
              })),
            ) !== null,
          dismissedDate: plan?.horizonNudgeDismissed?.[item.id],
        });
      })
      .sort(
        (a, b) =>
          (a.version.payload.targetDate ?? 0) -
          (b.version.payload.targetDate ?? 0),
      )[0];
    return asking
      ? {
          goalId: asking.item.id,
          name: asking.version.payload.name,
          targetDate: asking.version.payload.targetDate ?? today,
        }
      : null;
  };

  const planned = [...bills, ...envelopes, ...goals];
  const isUnsorted =
    planned.length >= 3 &&
    planned.every(({ version }) => version.payload.priority === 'should');
  const answers = parseSetupAnswers(plan?.setup ?? null, null);
  const draftKind =
    keptDrafts
      .split('\n')
      .flatMap((key) => DRAFT_PICK_UP_KEYS[key] ?? [])
      .find(
        (kind) =>
          (isTrack || !TRACK_DRAFTS.includes(kind)) &&
          (hasEverHadIncome || !AFTER_INCOME_DRAFTS.includes(kind)),
      ) ?? null;

  const isLoaded =
    plan !== null &&
    isItemsLoaded &&
    isDaysLoaded &&
    isLedgerReady &&
    lookahead !== null;

  const skippedPays = listed.open
    .filter((day) => day.status === 'notArrived')
    .flatMap((day) => {
      const { until, bills } = getMissedPay(
        day,
        comingDays,
        billPayments,
        billCover,
        today,
        balances.hasMoney ? balances.freeToSpendCents : null,
        billFacts,
      );
      if (today >= until) return [];
      const shortCents = bills.reduce((sum, bill) => sum + bill.shortCents, 0);
      // "Your bills are covered" is never said while one is late.
      if (shortCents === 0 && getLateBills(lookahead).length > 0) return [];
      return [{ dayKey: day.dayKey, on: day.on, shortCents }];
    });

  const { cards, why } = buildHomeCards({
    today,
    isHidden,
    level,
    freeCents: balances.hasMoney ? balances.freeToSpendCents : null,
    hasConfirmedPay: confirmedEver === 'yes',
    openPays: listed.open
      .filter(
        (day) => day.status !== 'notArrived' && day.status !== 'confirmed',
      )
      .map((day) => ({
        dayKey: day.dayKey,
        on: day.on,
        sourceName: day.sourceName,
        amount: day.amount,
        isBankShown: shownDays.includes(day.dayKey),
      })),
    skippedPays,
    reconnects: links
      .filter((link) => link.status === 'needsAttention')
      .map((link) => ({
        linkId: link.id,
        bank: link.institutionName || LINK_WORDS.yourBank,
      })),
    notShared,
    problems: lookahead?.problems ?? [],
    billShorts,
    hasSpare,
    horizonShort: getHomeHorizonShort(lookahead, today),
    undated: lookahead?.undated ?? [],
    incomeEndsOn: lookahead?.incomeEndsOn ?? null,
    notices,
    dueBills,
    dueCosts: dueCosts.map(({ entry }) => ({
      costId: entry.costId,
      name: entry.costName,
      dueOn: entry.dueOn,
      isOverdue: entry.isOverdue,
    })),
    autoChecks: checks,
    subscriptionTasks,
    dueCards: dueCards.map((due, index) => ({
      cardId: due.card.id,
      name: getCardName(due.card, allCards),
      dueOn: due.dueOn,
      inDays: due.inDays,
      nextStep: (nextSteps[index] || null) as CardNextStep,
      isPastDue: due.isPastDue,
      minimumCents: minimums[index] === '' ? null : Number(minimums[index]),
      waitingCents: getCardToPayCents(
        due.waitingCents,
        getCardPendingCents(pendingByCard, due.card.id, due.waitingCents),
      ),
    })),
    halfPay: getHalfDonePay(
      plan?.paydaySteps ?? null,
      new Set(confirmedDays.split(',')),
      now,
    ),
    comingUp,
    payMoves: getPayMoves(),
    cardMoves: getWaitingCardMoves(
      moveRows,
      savedMoves,
      landedMoves,
      dueCards,
    ).map(({ due, cents }) => ({
      cardId: due.card.id,
      name: getCardName(due.card, allCards),
      cents,
    })),
    emailConfirm: getEmailConfirm(),
    overdueEmails: overdueEmails.length,
    toPlace:
      needsHome.moves.length +
      needsHome.moneyIn.length +
      needsHome.maybeTwice.length +
      needsHome.charges.length,
    placeable: needsHome.maybeTwice.length + needsHome.charges.length,
    purchasesSince: purchases.filter(
      (purchase) =>
        purchase.date >= today - DAY_MS &&
        purchase.amountCents > 0 &&
        !purchase.billRef &&
        purchase.pairKind === null &&
        purchase.incomeDayId === null,
    ),
    doneForYou: getDoneForYou(),
    isMainAccountAsked: mainAsk.isAsked,
    isPaySplit: namedPayAccountIds !== '',
    unheldIds: holds.isOnHome ? holds.unheld.map(({ id }) => id) : [],
    ruleIds: rules.map(({ id }) => id),
    draftKind,
    isPrioritiesAsked: isUnsorted && !isPrioritiesDismissed,
    horizonNudge: getHorizonNudge(),
    isTrackInvited:
      level === 'plan' &&
      confirmedEver === 'yes' &&
      (plan?.trackingPeriods.length ?? 0) === 0 &&
      !isTrackDismissed,
    isBankBackedNew:
      isBankReady && plan?.bankBackedSeenAt === null && backing.isBacked,
    isSettingsMovedNew: hasIncome && (answers?.committedAt ?? null) === null,
    skippedPicks,
    closedIds,
  });

  const save = async (ids: string[], closedAt: number | null) => {
    if (!user || ids.length === 0) return;
    const held = Object.fromEntries(ids.map((id) => [id, closedAt]));
    const standing = why.flatMap((entry) => entry.closeIds);
    dispatch(holdClosedCards(held));
    const write = queueWrite(async () =>
      setClosedCards(
        user.uid,
        await getRunwayEncryption(user.uid),
        (current) =>
          closedAt === null
            ? withoutClosedCards(current, ids)
            : withClosedCards(current, ids, closedAt, standing),
      ),
    );
    try {
      await write;
      await waitUntil(
        () =>
          ids.every((id) => !(id in store.getState().runway.heldClosedCards)),
        { timeoutMs: HOLD_TIMEOUT_MS },
      );
      dispatch(releaseClosedCards(held));
    } catch (error) {
      console.error('Saving a closed card failed', error);
      dispatch(releaseClosedCards(held));
      if (auth.currentUser?.uid === user.uid) {
        addToast({ title: HOME_CARD_WORDS.failed, type: 'error' });
      }
    }
  };

  const findCloseIds = (id: string) =>
    why.find((entry) => entry.id === id)?.closeIds ?? [];
  const close = (id: string) => {
    const ids = findCloseIds(id);
    closedMarks.set(id, ids);
    return save(ids, Date.now());
  };
  const undoClose = (id: string) =>
    save(closedMarks.get(id) ?? findCloseIds(id), null);

  return { cards, why, isLoaded, close, undoClose };
}
