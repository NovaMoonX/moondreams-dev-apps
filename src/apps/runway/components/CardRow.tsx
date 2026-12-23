import { join } from '@moondreamsdev/dreamer-ui/utils';

import { useAppSelector } from '@/store';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import BankBadge from '@apps/runway/components/BankBadge';
import { useBankSharing } from '@apps/runway/hooks/useBankSharing';
import ItemRow from '@apps/runway/components/ItemRow';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  CARD_WORDS,
  LINK_WORDS,
  STARTED_PAYMENT_WORDS,
} from '@apps/runway/constants';
import { selectBankOwedByCard } from '@apps/runway/store/selectors/cardBankSelectors';
import {
  getCardPendingCents,
  getCardToPayCents,
  selectPendingByCard,
} from '@apps/runway/store/selectors/cardPendingSelectors';
import {
  selectBankDueByCard,
  selectCardsWithBankDue,
} from '@apps/runway/store/selectors/cardStatementSelectors';
import { getMinimumDue } from '@apps/runway/engine/cards';
import type { DateOnly, OpenCard } from '@apps/runway/types';
import {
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
  const dueText = describeCardDue(card, today, due, true);
  const getDetail = () => {
    if (typedCard.archivedAt !== null) return CARD_WORDS.archivedOwing;
    if (reserveCents < 0) {
      return CARD_WORDS.paidAhead(formatCents(-reserveCents));
    }
    if (reserveCents === 0 && due === null) return CARD_WORDS.allPaidUp;
    if (dueText !== null) return dueText;
    return card.linkId === null && card.dueDay === null
      ? CARD_WORDS.addedByYou
      : CARD_WORDS.waiting;
  };
  const { isNotShared } = useBankSharing(card.id, card.linkId);
  const needsSignIn = useAppSelector((state) =>
    state.runway.links.some(
      (link) => link.id === card.linkId && link.status === 'needsAttention',
    ),
  );
  const isSoon = isCardDueSoon(card, reserveCents, today, due);
  const getPill = () => {
    if (needsSignIn) {
      return { text: CARD_WORDS.reconnectPill, isLate: false };
    }
    return isSoon && dueText !== null
      ? { text: dueText, isLate: due?.isPastDue === true }
      : null;
  };
  const pill = getPill();
  const parts = [
    pill === null || needsSignIn || typedCard.archivedAt !== null
      ? getDetail()
      : null,
    isNotShared
      ? null
      : onItsWayCents > 0
        ? STARTED_PAYMENT_WORDS.onItsWay(formatCentsShort(onItsWayCents))
        : isMinimumShown
          ? describeMinimumShort(minimumCents)
          : isMinimumAsked && reserveCents > 0
            ? CARD_WORDS.minimumAskShort
            : null,
    pendingCents > 0 && !isNotShared
      ? CARD_WORDS.pendingAmount(formatCentsShort(pendingCents))
      : null,
  ].filter((part) => part !== null);
  const spoken = [
    name,
    pill?.text ?? null,
    isNotShared ? LINK_WORDS.notSharedShort : null,
  ].filter(Boolean);
  return (
    <ItemRow
      name={name}
      nameLines={3}
      leading={<BankBadge name={card.issuer} linkId={card.linkId} />}
      detail={pill === null ? parts.join('\u00a0· ') : null}
      detailNode={
        pill === null ? undefined : (
          <span className='text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm'>
            <span
              className={join(
                'rounded-full border px-2 text-xs leading-5 font-semibold whitespace-nowrap',
                pill.isLate
                  ? 'border-destructive text-destructive'
                  : 'border-(--runway-warning-edge) bg-(--runway-warning-soft) text-(--runway-warning-ink)',
              )}
            >
              {pill.text}
            </span>
            {parts.length > 0 && (
              <span>
                <MaskedText>{parts.join('\u00a0· ')}</MaskedText>
              </span>
            )}
            {isNotShared && (
              <span className='text-(--runway-warning-ink)'>
                {LINK_WORDS.notSharedShort}
              </span>
            )}
          </span>
        )
      }
      detailNote={isNotShared ? LINK_WORDS.notSharedShort : null}
      figure={formatCents(getCardToPayCents(reserveCents, pendingCents))}
      ariaLabel={`${spoken.join('. ')}. Open`}
      onOpen={onOpen}
    />
  );
}

export default CardRow;
