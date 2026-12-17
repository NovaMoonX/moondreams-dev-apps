import { ArrowRight } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import CodeChip from '@/components/CodeChip';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useAppSelector } from '@/store';
import { ActionTitle } from '@apps/runway/components/ActionSection';
import BankBadge from '@apps/runway/components/BankBadge';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { SET_HELD_WORDS } from '@apps/runway/constants';
import { selectAccounts } from '@apps/runway/store/selectors/runwaySelectors';
import type { MoveRoute } from '@apps/runway/types';

interface MoveSavedViewProps {
  route: MoveRoute;
  /** Null for a move between two banks, which takes no memo. */
  code: string | null;
  /** The amount, formatted. */
  money: string;
  /** Opens the list of bank transfers still to make; the door is left out without it. It is called before `onDone`. */
  onSeeToMove?: () => void;
  onDone: () => void;
}

/** What a saved move between two accounts leaves to do: the route as two bank logos, the code for the transfer's memo (none between two banks) and the way to the list of transfers waiting. */
function MoveSavedView({
  route,
  code,
  money,
  onSeeToMove,
  onDone,
}: MoveSavedViewProps) {
  const accounts = useAppSelector(selectAccounts);
  const from = accounts.find((account) => account.id === route.fromAccountId);
  const to = accounts.find((account) => account.id === route.toAccountId);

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
              {SET_HELD_WORDS.savedBody(money, from.name, to.name)}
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
