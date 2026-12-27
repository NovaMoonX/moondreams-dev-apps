import { ArrowRight } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import CodeChip from '@/components/CodeChip';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useAppSelector } from '@/store';
import { ActionTitle } from '@apps/runway/components/ActionSection';
import BankBadge from '@apps/runway/components/BankBadge';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { SET_HELD_WORDS } from '@apps/runway/constants';
import { hasBankBalance } from '@apps/runway/engine/accounts';
import { selectAccounts } from '@apps/runway/store/selectors/runwaySelectors';
import type { MoveRoute, OpenAccount } from '@apps/runway/types';

interface MoveSavedViewProps {
  route: MoveRoute;
  /** Null for a move between two banks, which takes no memo. */
  code: string | null;
  money: string;
  /** The envelopes, bills and goals the move has already changed. */
  items: readonly string[];
  onSeeToMove?: () => void;
  onDone: () => void;
}

function MoveSavedView({
  route,
  code,
  money,
  items,
  onSeeToMove,
  onDone,
}: MoveSavedViewProps) {
  const accounts = useAppSelector(selectAccounts);
  const from = accounts.find((account) => account.id === route.fromAccountId);
  const to = accounts.find((account) => account.id === route.toAccountId);
  const balances = useAppSelector((state) => state.runway.accountBalances);
  const toBank = (account: OpenAccount) => ({
    name: account.name,
    isFromBank: hasBankBalance(account, balances),
  });

  return (
    <div className='flex flex-1 flex-col gap-3 [&_.form-footer]:mt-auto'>
      <ActionTitle>{SET_HELD_WORDS.savedTitle}</ActionTitle>
      {from !== undefined && to !== undefined && (
        <>
          <div className='flex items-center gap-3' aria-hidden='true'>
            <BankBadge name={from.institution} linkId={from.linkId} />
            <ArrowRight className='text-muted-foreground size-4 shrink-0' />
            <BankBadge name={to.institution} linkId={to.linkId} />
          </div>
          <p className='text-muted-foreground text-sm'>
            <MaskedText>
              {SET_HELD_WORDS.savedBody(money, toBank(from), toBank(to), items)}
            </MaskedText>
          </p>
        </>
      )}
      {code !== null && (
        <>
          <p className='text-foreground text-[15px] font-medium'>
            {SET_HELD_WORDS.savedMemo(code)}
          </p>
          <div>
            <CodeChip code={code} label={SET_HELD_WORDS.copyCode} isLarge />
          </div>
        </>
      )}
      {onSeeToMove !== undefined && (
        <div>
          <Button
            type='button'
            variant='tertiary'
            className='h-auto min-h-10 px-0 text-sm'
            onClick={() => {
              onSeeToMove();
              onDone();
            }}
          >
            {SET_HELD_WORDS.seeToMove}
          </Button>
        </div>
      )}
      <ModalFooterActions
        rightActions={
          <Button type='button' onClick={onDone}>
            {SET_HELD_WORDS.done}
          </Button>
        }
      />
    </div>
  );
}

export default MoveSavedView;
