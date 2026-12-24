import type { ReactNode } from 'react';

import { ChevronRight, TriangleAlert } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import DetailSheet from '@/components/DetailSheet';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { formatCents } from '@/utils/moneyUtils';
import BankBadge from '@apps/runway/components/BankBadge';
import HopRoute from '@apps/runway/components/HopRoute';
import { CARD_DUE_WARN_DAYS, CARD_MOVE_WORDS } from '@apps/runway/constants';
import { getCardName } from '@apps/runway/engine/cardNames';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { getDueCards } from '@apps/runway/engine/cards';
import { getListedCards } from '@apps/runway/engine/moveTick';
import { getWaitingCardMoves } from '@apps/runway/hooks/useOpenCardMoves';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectCardMovesSaved,
  selectLandedMoveIds,
} from '@apps/runway/store/selectors/cardMoveSelectors';
import { selectCardMoveRows } from '@apps/runway/store/selectors/waitingMoveSelectors';
import {
  selectBankDueByCard,
  selectCardsWithBankDue,
} from '@apps/runway/store/selectors/cardStatementSelectors';
import {
  selectAccounts,
  selectAllCards,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getAccountMoveName } from '@apps/runway/utils/accountText';
import { getOpenCardMoves } from '@apps/runway/utils/cardMoveRecords';
import { describeCardDue } from '@apps/runway/utils/cardText';

function MoveRow({
  leading,
  title,
  subtitle,
  route,
  ariaLabel,
  onClick,
}: {
  leading: ReactNode;
  title: string;
  subtitle: ReactNode;
  route: ReactNode;
  ariaLabel: string;
  onClick: () => void;
}) {
  return (
    <Button
      type='button'
      variant='tertiary'
      className='bg-card border-border hover:bg-muted/60 h-auto min-h-11 w-full min-w-0 items-center justify-start gap-3 rounded-2xl border px-3! py-1.5 text-left font-normal whitespace-normal'
      onClick={onClick}
      aria-label={ariaLabel}
    >
      {leading}
      <span className='min-w-0 flex-1'>
        <span className='text-foreground block text-sm font-medium'>
          {title}
        </span>
        <span className='text-muted-foreground block text-[13px]'>
          <span className='line-clamp-2'>{subtitle}</span>
        </span>
        {route}
      </span>
      <ChevronRight
        className='text-muted-foreground h-4 w-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

interface CardMoveListSheetProps {
  onClose: () => void;
  onPick: (cardId: string) => void;
}

function CardMoveListSheet({ onClose, onPick }: CardMoveListSheetProps) {
  const cards = useAppSelector(selectAllCards);
  const balances = useAppSelector(selectBalances);
  const bankDueCards = useAppSelector(selectCardsWithBankDue);
  const bankDue = useAppSelector(selectBankDueByCard);
  const moves = useAppSelector((state) => state.runway.moves);
  const startDate = useAppSelector(
    (state) => state.runway.plan?.startDate ?? 0,
  );
  const moveRows = useAppSelector(selectCardMoveRows);
  const savedMoves = useAppSelector(selectCardMovesSaved);
  const landedMoves = useAppSelector(selectLandedMoveIds);
  const accounts = useAppSelector(selectAccounts);
  const mask = useMaskedText();
  const today = todayAsUtcDate(useNow(60_000));
  const dueCards = getDueCards(
    getListedCards(bankDueCards, balances.reserveByCard),
    balances.reserveByCard,
    moves,
    today,
    CARD_DUE_WARN_DAYS,
    startDate,
    bankDue,
  );
  const entries = getWaitingCardMoves(
    moveRows,
    savedMoves,
    landedMoves,
    dueCards,
  ).map(({ due, cents }) => {
    const [largest, ...more] = getOpenCardMoves(
      moveRows,
      savedMoves,
      landedMoves,
      due.card.id,
      due.dueOn,
    ).sort((a, b) => b.cents - a.cents);
    const nameOf = (id: string) => {
      const account = accounts.find((entry) => entry.id === id);
      return account ? getAccountMoveName(account, accounts) : '';
    };
    return {
      route: {
        fromId: largest.fromAccountId,
        fromName: nameOf(largest.fromAccountId),
        toId: largest.toAccountId,
        toName: nameOf(largest.toAccountId),
        moreCount: more.length,
      },
      id: due.card.id,
      card: due.card,
      name: getCardName(due.card, cards),
      isOverdue: due.isPastDue,
      amount: mask(formatCents(cents)),
      due: describeCardDue(due.card, today, due, true),
    };
  });

  return (
    <DetailSheet isOpen onClose={onClose} title={CARD_MOVE_WORDS.listTitle}>
      <div className='flex flex-col gap-2'>
        {entries.map((entry) => (
          <MoveRow
            key={entry.id}
            leading={
              <BankBadge name={entry.card.issuer} linkId={entry.card.linkId} />
            }
            title={entry.name}
            subtitle={
              <>
                {entry.amount}
                {entry.due !== null && ' · '}
                {entry.isOverdue ? (
                  <span className='inline-flex items-center gap-1 align-bottom text-(--runway-warning-ink)'>
                    <TriangleAlert
                      className='size-3.5 shrink-0'
                      aria-hidden='true'
                    />
                    {entry.due}
                  </span>
                ) : (
                  entry.due
                )}
              </>
            }
            route={
              <span className='mt-1 flex flex-wrap items-center gap-x-1.5'>
                <HopRoute
                  fromAccountId={entry.route.fromId}
                  fromName={entry.route.fromName}
                  toAccountId={entry.route.toId}
                  toName={entry.route.toName}
                  accounts={accounts}
                />
                {entry.route.moreCount > 0 && (
                  <span className='text-muted-foreground text-sm'>
                    {CARD_MOVE_WORDS.moreRoutes(entry.route.moreCount)}
                  </span>
                )}
              </span>
            }
            ariaLabel={CARD_MOVE_WORDS.openRoute(
              entry.name,
              entry.route.fromName,
              entry.route.toName,
              entry.route.moreCount,
            )}
            onClick={() => onPick(entry.id)}
          />
        ))}
      </div>
    </DetailSheet>
  );
}

export default CardMoveListSheet;
