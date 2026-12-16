import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { UNDO_WINDOW_MS } from '@/lib/undo';
import { formatCents } from '@/utils/moneyUtils';
import { useAppSelector } from '@/store';
import HopRoute from '@apps/runway/components/HopRoute';
import ItemRow from '@apps/runway/components/ItemRow';
import { CARD_MOVE_WORDS } from '@apps/runway/constants';
import { getCardMoveTickKey } from '@apps/runway/hooks/useCardMoveTicks';
import { useOpenCardMoves } from '@apps/runway/hooks/useOpenCardMoves';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import type { CardMoveRow } from '@apps/runway/store/selectors/cardMoveSelectors';
import { selectAccounts } from '@apps/runway/store/selectors/runwaySelectors';
import { getAccountMoveName } from '@apps/runway/utils/accountText';
import { describeMoveEnvelopes } from '@apps/runway/utils/cardMoveText';
import type { DateOnly } from '@apps/runway/types';

interface CardMoveRowsProps {
  cardId: string;
  dueOn: DateOnly;
}

/** Where a card's money waits and has to be moved before it is due: each move is two accounts and an arrow, the envelopes it is for beneath, and a tick that only says it was done (Runway moves nothing). */
function CardMoveRows({ cardId, dueOn }: CardMoveRowsProps) {
  const { open, setTick } = useOpenCardMoves(cardId, dueOn);
  const accounts = useAppSelector(selectAccounts);
  const mask = useMaskedText();
  const { addToast } = useToast();
  if (open.length === 0) return null;
  const tickMove = (row: CardMoveRow, amount: string) => {
    const key = getCardMoveTickKey(
      cardId,
      dueOn,
      row.fromAccountId,
      row.toAccountId,
      row.cents,
    );
    setTick(key, true);
    addToast({
      title: CARD_MOVE_WORDS.ticked(amount),
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: CARD_MOVE_WORDS.undo,
        onClick: () => setTick(key, false),
      },
    });
  };
  const nameOf = (id: string) => {
    const account = accounts.find((entry) => entry.id === id);
    return account ? getAccountMoveName(account, accounts) : '';
  };
  const describe = (row: CardMoveRow) =>
    row.envelopes.length === 0
      ? CARD_MOVE_WORDS.forCard
      : CARD_MOVE_WORDS.forEnvelopes(describeMoveEnvelopes(row.envelopes));
  return (
    <div className='space-y-2'>
      <h3 className='text-muted-foreground text-sm font-medium'>
        {CARD_MOVE_WORDS.heading}
      </h3>
      <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
        {open.map((row) => {
          const amount = mask(formatCents(row.cents));
          return (
            <ItemRow
              key={row.fromAccountId + row.toAccountId}
              name={amount}
              detailNode={
                <span className='block min-w-0 space-y-0.5'>
                  <HopRoute
                    fromAccountId={row.fromAccountId}
                    fromName={nameOf(row.fromAccountId)}
                    toAccountId={row.toAccountId}
                    toName={nameOf(row.toAccountId)}
                    accounts={accounts}
                  />
                  <span className='text-muted-foreground block truncate text-xs'>
                    {mask(describe(row))}
                  </span>
                </span>
              }
              ariaLabel={`${amount}. ${mask(describe(row))}`}
              hiddenAriaLabel={describe(row)}
              tick={{
                checked: false,
                onChange: () => tickMove(row, amount),
                label: CARD_MOVE_WORDS.tickAria(amount),
              }}
            />
          );
        })}
      </ul>
    </div>
  );
}

export default CardMoveRows;
