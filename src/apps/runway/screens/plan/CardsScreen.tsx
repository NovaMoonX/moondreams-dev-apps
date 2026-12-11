import { useState } from 'react';
import { CreditCard } from 'lucide-react';

import EmptyCard from '@/components/EmptyCard';
import FloatingAction from '@/components/FloatingAction';
import SectionHeader from '@/components/SectionHeader';
import { useAppSelector } from '@/store';
import CardRow from '@apps/runway/components/CardRow';
import CardSheets, {
  type OpenedCard,
} from '@apps/runway/components/CardSheets';
import { CARD_WORDS } from '@apps/runway/constants';
import AddMethodSheet from '@apps/runway/components/AddMethodSheet';
import { useCanLinkBank } from '@apps/runway/hooks/useCanLinkBank';
import LinkBankScreen from '@apps/runway/screens/link/LinkBankScreen';
import CardForm from '@apps/runway/forms/CardForm';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectAllCards,
  selectIsMovesLoaded,
  selectIsRecordsReady,
} from '@apps/runway/store/selectors/runwaySelectors';
import { useNow } from '@/hooks/useNow';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { describeCardsOwed } from '@apps/runway/utils/cardText';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import {
  setOpenItemRequest,
  useOpenItemRequest,
} from '@apps/runway/utils/openItemRequest';
import {
  selectPendingByCard,
  toPostedByCard,
} from '@apps/runway/store/selectors/cardPendingSelectors';
import { getListedCards } from '@apps/runway/engine/moveTick';

function CardsScreen() {
  const today = todayAsUtcDate(useNow(60_000));
  const allCards = useAppSelector(selectAllCards);
  const balances = useAppSelector(selectBalances);
  const isLedgerReady = useAppSelector(
    (state) => selectIsMovesLoaded(state) && selectIsRecordsReady(state),
  );
  const { addRequest, clearAdd } = useRunwayUrlState();
  const [formKey, setFormKey] = useState<number | null>(null);
  const isRequested = addRequest === 'card';
  const [open, setOpen] = useState<OpenedCard | null>(null);
  const requestedCard = useOpenItemRequest();
  const canLink = useCanLinkBank();
  const [addStep, setAddStep] = useState<'pick' | 'link' | null>(null);

  // An archived card that still waits to be paid stays listed, so it can be paid off.
  const cards = getListedCards(allCards, balances.reserveByCard);
  const pendingByCard = useAppSelector(selectPendingByCard);
  const mask = useMaskedText();
  const { isHidden } = useValuesHidden();

  return (
    <div className='space-y-4'>
      <SectionHeader
        title={CARD_WORDS.sectionTitle}
        subtitle={
          isLedgerReady && cards.length > 0
            ? mask(
                describeCardsOwed(
                  cards,
                  toPostedByCard(balances.reserveByCard, pendingByCard),
                  isHidden,
                ),
              )
            : undefined
        }
      />
      {!isLedgerReady ? (
        <p className='text-muted-foreground text-sm' role='status'>
          {CARD_WORDS.loading}
        </p>
      ) : cards.length === 0 ? (
        <EmptyCard icon={<CreditCard className='h-5 w-5' />}>
          {CARD_WORDS.emptyTitle}
        </EmptyCard>
      ) : (
        <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
          {cards.map((card) => (
            <CardRow
              key={card.id}
              card={card}
              allCards={allCards}
              reserveCents={balances.reserveByCard[card.id] ?? 0}
              today={today}
              onOpen={() => setOpen({ cardId: card.id, view: 'menu' })}
            />
          ))}
        </ul>
      )}
      <FloatingAction
        label={CARD_WORDS.add}
        icon={<CreditCard className='h-5 w-5' aria-hidden='true' />}
        onClick={() =>
          canLink
            ? setAddStep('pick')
            : setFormKey((current) => (current ?? 0) + 1)
        }
      />
      {addStep === 'pick' && (
        <AddMethodSheet
          kind='card'
          onClose={() => setAddStep(null)}
          onLink={() => setAddStep('link')}
          onManual={() => {
            setAddStep(null);
            setFormKey((current) => (current ?? 0) + 1);
          }}
        />
      )}
      {addStep === 'link' && (
        <LinkBankScreen onClose={() => setAddStep(null)} />
      )}
      {(formKey !== null || isRequested) && (
        <CardForm
          key={formKey ?? 'requested'}
          isOpen
          onClose={() => {
            setFormKey(null);
            clearAdd();
          }}
        />
      )}
      <CardSheets
        cards={cards}
        open={
          open ??
          (requestedCard === null
            ? null
            : { cardId: requestedCard.itemId, view: 'menu' })
        }
        onChange={(next) => {
          setOpen(next);
          if (next === null) setOpenItemRequest(null);
        }}
      />
    </div>
  );
}

export default CardsScreen;
