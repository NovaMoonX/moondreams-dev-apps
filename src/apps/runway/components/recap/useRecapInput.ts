import { useMemo } from 'react';

import { useIsShortScreen } from '@/hooks/useIsShortScreen';
import { useNow } from '@/hooks/useNow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { useAskFacts } from '@apps/runway/ask/useAskFacts';
import { useHomeCards } from '@apps/runway/hooks/useHomeCards';
import { buildSnapshot, toRecapCards } from '@apps/runway/recap/buildRecap';
import { toRecapMovements } from '@apps/runway/recap/movements';
import { getLateBills } from '@apps/runway/utils/lookaheadText';
import type { RecapCard, RecapPurchase } from '@apps/runway/recap/types';

export function useRecapInput() {
  const now = useNow(60_000);
  const isShort = useIsShortScreen();
  const isVeryShort = useIsShortScreen(430);
  const {
    facts,
    recapFigures,
    lookahead,
    isLoaded: areFactsLoaded,
  } = useAskFacts();
  const homeCards = useHomeCards();
  const { isHidden } = useValuesHidden();
  const plan = useAppSelector((state) => state.runway.plan);
  const spending = useAppSelector((state) => state.runway.purchases);
  const loadedFrom = useAppSelector((state) => state.runway.purchasesFrom);
  const areRecordsLoaded = useAppSelector(
    (state) => state.runway.isBillRemindersLoaded && state.runway.isLinksLoaded,
  );
  const days = useAppSelector((state) => state.runway.days);
  const versions = useAppSelector((state) => state.runway.versions);
  const moves = useAppSelector((state) => state.runway.moves);
  const records = useAppSelector((state) => state.runway.records);
  const movements = useMemo(
    () => toRecapMovements(moves, records, days, versions),
    [moves, records, days, versions],
  );
  const allCards = homeCards.cards.flatMap((card) =>
    card.id === 'more' ? card.more : [card],
  );
  const cards = toRecapCards(allCards);

  const purchases: RecapPurchase[] = spending
    .filter(
      (purchase) =>
        purchase.pairKind === null &&
        (purchase.amountCents < 0 ||
          (!purchase.billRef && purchase.incomeDayId === null)),
    )
    .map((purchase) => ({
      id: purchase.id,
      lines: purchase.lines,
      name: purchase.merchant ?? purchase.label ?? 'another place',
      cents: purchase.amountCents,
      createdAt: purchase.createdAt,
      on: purchase.date,
      holderId: purchase.paidByCardId ?? purchase.accountId,
    }));

  const toBehind = (
    id: string,
    title: string,
    line: string,
    action: RecapCard['action'],
  ): RecapCard => ({
    id,
    kind: 'behind',
    need: 'act',
    rank: 0,
    title,
    line,
    door: null,
    action,
  });
  const listBehind = () => {
    const late = [
      ...getLateBills(lookahead).map((bill) =>
        toBehind(
          `bill:${bill.billId}`,
          `${bill.name} is still late`,
          `Bill · was due ${formatDateOrdinalUTC(bill.dueOn)}`,
          { door: 'bill', itemId: bill.billId },
        ),
      ),
      ...(lookahead?.dueCosts ?? [])
        .filter((cost) => cost.isOverdue)
        .map((cost) =>
          toBehind(
            `cost:${cost.costId}`,
            `${cost.costName} is still late`,
            `${cost.itemName} cost · was due ${formatDateOrdinalUTC(cost.dueOn)}`,
            { door: 'horizonShort', itemId: cost.itemId },
          ),
        ),
    ];
    if (late.length > 0) return late;
    return (facts.problems ?? []).map((problem) =>
      toBehind(
        `short:${problem.name}`,
        `${problem.name} is still short`,
        `Due ${formatDateOrdinalUTC(problem.on)}`,
        { door: 'fixes' },
      ),
    );
  };
  const getMaxNeeds = () => {
    if (isVeryShort) return 2;
    return isShort ? 3 : 4;
  };
  const isLoaded =
    plan !== null && areRecordsLoaded && areFactsLoaded && homeCards.isLoaded;
  const input = {
    now,
    timeZone: null,
    cards,
    figures: recapFigures,
    snapshots: plan?.recapSnapshots ?? [],
    purchases,
    movements,
    loadedFrom,
    level: facts.level,
    behind: listBehind(),
    maxNeeds: getMaxNeeds(),
    areAmountsHidden: isHidden,
    isOn: plan?.recapOffAt === null,
    startDate: plan?.startDate ?? null,
    seenOn: plan?.recapSeenOn ?? null,
    isLoaded,
  };

  return {
    input,
    cards: allCards,
    close: homeCards.close,
    nextPay: facts.pays[0] ?? null,
    isFromBank: facts.isFromBank,
    snapshot: buildSnapshot(recapFigures, now, null),
  };
}
