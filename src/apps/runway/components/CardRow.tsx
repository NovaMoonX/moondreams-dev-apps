import { useAppSelector } from '@/store';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import BankBadge from '@apps/runway/components/BankBadge';
import { useBankSharing } from '@apps/runway/hooks/useBankSharing';
import ItemRow from '@apps/runway/components/ItemRow';
import {
  CARD_WORDS,
  LINK_WORDS,
  STARTED_PAYMENT_WORDS,
} from '@apps/runway/constants';
import { selectBankOwedByCard } from '@apps/runway/store/selectors/cardBankSelectors';
import {
  getCardPendingCents,
  selectPendingByCard,
} from '@apps/runway/store/selectors/cardPendingSelectors';
import {
  selectBankDueByCard,
  selectCardsWithBankDue,
} from '@apps/runway/store/selectors/cardStatementSelectors';
import { getMinimumDue } from '@apps/runway/engine/cards';
import type { DateOnly, OpenCard } from '@apps/runway/types';
import {
  dayOf,
  describeCardDue,
  describeMinimumShort,
  getCardDueNow,
  getMinimumDueOn,
  isCardDueSoon,
  getCardNameWithLastFour,
} from '@apps/runway/utils/cardText';
import { getLinkedStatement } from '@apps/runway/engine/moveTick';

interface CardRowProps {
  card: OpenCard;
  allCards: readonly OpenCard[];
  reserveCents: number;
  today: DateOnly;
  onOpen: () => void;
}

/** A card as a row: the bank's initial, its name, when it is due (else what it waits for) and what waits to be paid. */
function CardRow({
  card: typedCard,
  allCards,
  reserveCents,
  today,
  onOpen,
}: CardRowProps) {
  const card =
    useAppSelector(selectCardsWithBankDue).find(
      (entry) => entry.id === typedCard.id,
    ) ?? typedCard;
  const name = getCardNameWithLastFour(card, allCards);
  const statement = useAppSelector((state) =>
    getLinkedStatement(state.runway, card),
  );
  const moves = useAppSelector((state) => state.runway.moves);
  const startDate = useAppSelector(
    (state) => state.runway.plan?.startDate ?? 0,
  );
  const bankDue = useAppSelector(selectBankDueByCard);
  const due = getCardDueNow(
    card,
    { [card.id]: reserveCents },
    moves,
    today,
    startDate,
    bankDue,
  );
  const minimumCents = getMinimumDue(
    statement,
    getMinimumDueOn(card, due, today),
  );
  const pendingCents = getCardPendingCents(
    useAppSelector(selectPendingByCard),
    card.id,
    reserveCents,
  );
  const onItsWayCents = (
    useAppSelector(selectBankOwedByCard)[card.id]?.waiting ?? []
  ).reduce((sum, entry) => sum + entry.payment.amountCents, 0);
  const isMinimumShown = reserveCents > 0 && minimumCents !== null;
  const isMinimumAsked = useAppSelector(
    (state) =>
      selectBankOwedByCard(state)[card.id] !== undefined &&
      state.runway.links.some(
        (link) =>
          link.id === card.linkId &&
          link.status === 'active' &&
          link.cardDetails === 'needsConsent',
      ),
  );
  // Beside a minimum a "not paid by" tail would run the line to three rows at 320px, so only the date stays.
  const dueText =
    isMinimumShown && due?.rolledFrom
      ? CARD_WORDS.dueOn(dayOf(due.dueOn))
      : describeCardDue(card, today, due);
  const detail =
    dueText ??
    (reserveCents > 0
      ? CARD_WORDS.waiting
      : reserveCents < 0
        ? CARD_WORDS.paidAhead(formatCents(-reserveCents))
        : CARD_WORDS.nothingToPay);
  const { isNotShared } = useBankSharing(card.id, card.linkId);
  const parts = [
    detail,
    onItsWayCents > 0
      ? STARTED_PAYMENT_WORDS.onItsWay(formatCentsShort(onItsWayCents))
      : isMinimumShown
        ? describeMinimumShort(minimumCents)
        : isMinimumAsked && reserveCents > 0
          ? CARD_WORDS.minimumAskShort
          : null,
    pendingCents > 0
      ? CARD_WORDS.pendingAmount(formatCentsShort(pendingCents))
      : null,
  ].filter((part) => part !== null);
  return (
    <ItemRow
      name={name}
      leading={<BankBadge name={card.issuer} linkId={card.linkId} />}
      detail={parts.join(' ·\u00a0')}
      isDetailWarning={isCardDueSoon(card, reserveCents, today, due)}
      isDetailInked
      detailNote={isNotShared ? LINK_WORDS.notSharedShort : null}
      figure={formatCents(Math.max(0, reserveCents - pendingCents))}
      ariaLabel={`${name}${isNotShared ? `. ${LINK_WORDS.notSharedShort}` : ''}. Open`}
      onOpen={onOpen}
    />
  );
}

export default CardRow;
