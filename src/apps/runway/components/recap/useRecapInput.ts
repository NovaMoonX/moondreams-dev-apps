import { useNow } from '@/hooks/useNow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { useAskFacts } from '@apps/runway/ask/useAskFacts';
import { useHomeCards } from '@apps/runway/hooks/useHomeCards';
import { buildSnapshot } from '@apps/runway/recap/buildRecap';
import type {
  RecapCard,
  RecapInput,
  RecapPurchase,
} from '@apps/runway/recap/types';

export function useRecapInput() {
  const now = useNow(60_000);
  const { facts, recapFigures, isLoaded: areFactsLoaded } = useAskFacts();
  const homeCards = useHomeCards();
  const { isHidden } = useValuesHidden();
  const plan = useAppSelector((state) => state.runway.plan);
  const spending = useAppSelector((state) => state.runway.purchases);
  const allCards = homeCards.cards.flatMap((card) =>
    card.id === 'more' ? card.more : [card],
  );
  const cards: RecapCard[] = allCards.map(
    ({ id, kind, need, rank, title, line }) => ({
      id,
      kind,
      need,
      rank,
      title,
      line,
      door: null,
    }),
  );

  const purchases: RecapPurchase[] = spending
    .filter(
      (purchase) =>
        purchase.pairKind === null &&
        (purchase.amountCents < 0 ||
          (!purchase.billRef && purchase.incomeDayId === null)),
    )
    .map((purchase) => ({
      name: purchase.merchant ?? purchase.label ?? 'another place',
      cents: purchase.amountCents,
      createdAt: purchase.createdAt,
      holderId: purchase.paidByCardId ?? purchase.accountId,
    }));

  const getBehind = (): RecapInput['behind'] => {
    if (facts.isLate) return 'late';
    const isShort =
      (facts.problems?.length ?? 0) > 0 || (facts.freeCents ?? 0) < 0;
    return isShort ? 'short' : null;
  };
  const isLoaded = plan !== null && areFactsLoaded && homeCards.isLoaded;
  const input = {
    now,
    timeZone: null,
    cards,
    figures: recapFigures,
    snapshots: plan?.recapSnapshots ?? [],
    purchases,
    level: facts.level,
    behind: getBehind(),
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
