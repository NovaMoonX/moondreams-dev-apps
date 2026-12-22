import { useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';

import FloatingAction from '@/components/FloatingAction';
import Subview from '@/components/Subview';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { AccountMoveList } from '@apps/runway/components/AccountMoveList';
import MoveMoneySheet from '@apps/runway/components/MoveMoneySheet';
import { MOVE_MONEY_WORDS, PAIR_WORDS } from '@apps/runway/constants';

interface AccountMovesScreenProps {
  onClose: () => void;
}

/** Every move between the person's own accounts, newest first. */
function AccountMovesScreen({ onClose }: AccountMovesScreenProps) {
  const [isMoving, setIsMoving] = useState(false);
  return (
    <Subview
      title={PAIR_WORDS.screenTitle}
      onClose={onClose}
      headerAction={<ValuesEyeButton />}
    >
      <AccountMoveList />
      <FloatingAction
        isInSubview
        label={MOVE_MONEY_WORDS.title}
        icon={<ArrowLeftRight className='h-5 w-5' aria-hidden='true' />}
        onClick={() => setIsMoving(true)}
      />
      {isMoving && <MoveMoneySheet onClose={() => setIsMoving(false)} />}
    </Subview>
  );
}

export default AccountMovesScreen;
