import { useState } from 'react';

import SectionDivider from '@/components/SectionDivider';
import SectionHeader from '@/components/SectionHeader';
import ShowMoreButton from '@/components/ShowMoreButton';
import { useAppSelector } from '@/store';
import CardRow from '@apps/runway/components/CardRow';
import CardSheets, {
  type OpenedCard,
} from '@apps/runway/components/CardSheets';
import { CARD_WORDS, HOME_TILE_COUNT } from '@apps/runway/constants';
import { getNextDueOn } from '@apps/runway/engine/cards';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectCardsWithBankDue } from '@apps/runway/store/selectors/cardStatementSelectors';
import { selectAllCards } from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly } from '@apps/runway/types';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { describeCardsOwed } from '@apps/runway/utils/cardText';
import {
  selectPendingByCard,
  toPostedByCard,
} from '@apps/runway/store/selectors/cardPendingSelectors';
import { getListedCards } from '@apps/runway/engine/moveTick';

interface HomeCardsProps {
  today: DateOnly;
  /** Drawn under the accounts in one section: a "Cards" divider in place of its own header. */
  isInline?: boolean;
}

/** The cards on Home, a few to a screen: those due soonest with money waiting first, then the largest balance; "See all" opens the full list. */
function HomeCards({ today, isInline = false }: HomeCardsProps) {
  const allCards = useAppSelector(selectAllCards);
  const { reserveByCard } = useAppSelector(selectBalances);
  const { showPlanSection, showTab } = useRunwayUrlState();
  const [open, setOpen] = useState<OpenedCard | null>(null);
  const cards = getListedCards(allCards, reserveByCard);
  const waiting = (id: string) => reserveByCard[id] ?? 0;
  const bankDueCards = useAppSelector(selectCardsWithBankDue);
  const dueOf = (card: (typeof cards)[number]) =>
    waiting(card.id) > 0
      ? getNextDueOn(
          (bankDueCards.find((entry) => entry.id === card.id) ?? card).dueDay,
          today,
        )
      : null;
  const ranked = [...cards].sort((a, b) => {
    const dueA = dueOf(a);
    const dueB = dueOf(b);
    if (dueA !== null && dueB !== null)
      return dueA - dueB || waiting(b.id) - waiting(a.id);
    if (dueA !== null || dueB !== null) return dueA !== null ? -1 : 1;
    return waiting(b.id) - waiting(a.id);
  });
  const shown = ranked.slice(0, HOME_TILE_COUNT);
  const pendingByCard = useAppSelector(selectPendingByCard);
  const mask = useMaskedText();
  const { isHidden } = useValuesHidden();

  if (cards.length === 0) return null;
  const owed = mask(
    describeCardsOwed(
      cards,
      toPostedByCard(reserveByCard, pendingByCard),
      isHidden,
    ),
  );
  const hasMore = cards.length > shown.length;
  const seeAll = () => {
    showPlanSection('cards');
    showTab('plan');
  };
  return (
    <div className='space-y-2'>
      {isInline ? (
        <div className='space-y-1 pt-2'>
          <SectionDivider label={CARD_WORDS.homeTitle} />
          <p className='text-muted-foreground text-center text-sm'>{owed}</p>
        </div>
      ) : (
        <SectionHeader
          title={CARD_WORDS.homeTitle}
          subtitle={owed}
          action={
            hasMore && (
              <ShowMoreButton isHeaderAction onClick={seeAll}>
                {CARD_WORDS.homeSeeAll}
              </ShowMoreButton>
            )
          }
        />
      )}
      <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
        {shown.map((card) => (
          <CardRow
            key={card.id}
            card={card}
            allCards={allCards}
            reserveCents={waiting(card.id)}
            today={today}
            onOpen={() => setOpen({ cardId: card.id, view: 'menu' })}
          />
        ))}
      </ul>
      {isInline && hasMore && (
        <div className='flex justify-end'>
          <ShowMoreButton isHeaderAction onClick={seeAll}>
            {CARD_WORDS.homeSeeAllCards}
          </ShowMoreButton>
        </div>
      )}
      <CardSheets cards={cards} open={open} onChange={setOpen} />
    </div>
  );
}

export default HomeCards;
