import { ArrowLeftRight, ListChecks, Wallet } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import BackHeading from '@/components/BackHeading';
import ModalFooterActions from '@/components/ModalFooterActions';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { WorkedSum } from '@apps/runway/components/AccountContentsView';
import { ACCOUNT_WORDS, MOVE_MONEY_WORDS } from '@apps/runway/constants';
import type { OpenAccount } from '@apps/runway/types';
import type { ContentsRow } from '@apps/runway/utils/accountContents';

interface AccountGapViewProps {
  account: OpenAccount;
  rows: ContentsRow[];
  gapCents: number;
  getOpener: (row: ContentsRow) => (() => void) | null;
  onBack: () => void;
  /** Null when no payday move is still to be finished into this account. */
  onFinishMoves: (() => void) | null;
  /** Null when the bank gives the balance. */
  onUpdateBalance: (() => void) | null;
  onChooseHolds: () => void;
  /** Null with a single account. */
  onMoveMoney: (() => void) | null;
  onAccept: () => void;
}

/** Why the plan keeps more in an account than it holds, and the ways to close it. */
function AccountGapView({
  account,
  rows,
  gapCents,
  getOpener,
  onBack,
  onFinishMoves,
  onUpdateBalance,
  onChooseHolds,
  onMoveMoney,
  onAccept,
}: AccountGapViewProps) {
  return (
    <div className='space-y-4'>
      <BackHeading onBack={onBack} title={ACCOUNT_WORDS.gapTitle} />
      <WorkedSum
        rows={rows}
        balanceCents={account.balanceCents}
        resultLabel={ACCOUNT_WORDS.gapResult}
        resultCents={-gapCents}
        getOpener={getOpener}
        isShort
      />
      <div className='space-y-1.5'>
        <h3 className='text-muted-foreground text-xs font-medium'>
          {ACCOUNT_WORDS.gapFixes}
        </h3>
        <ActionGroup>
          {onFinishMoves && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<ArrowLeftRight />}
              label={ACCOUNT_WORDS.gapMoves}
              subtitle={ACCOUNT_WORDS.gapMovesSub}
              onClick={onFinishMoves}
            />
          )}
          {onUpdateBalance && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<Wallet />}
              label={ACCOUNT_WORDS.updateBalance}
              subtitle={
                account.balanceOn === null
                  ? ACCOUNT_WORDS.gapBalanceNone
                  : ACCOUNT_WORDS.gapBalanceFrom(
                      formatDateOrdinalUTC(account.balanceOn),
                    )
              }
              onClick={onUpdateBalance}
            />
          )}
          <ActionRow
            isGrouped
            hasChevron
            icon={<ListChecks />}
            label={ACCOUNT_WORDS.chooseHolds}
            subtitle={ACCOUNT_WORDS.gapHoldsSub}
            onClick={onChooseHolds}
          />
          {onMoveMoney && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<ArrowLeftRight />}
              label={MOVE_MONEY_WORDS.title}
              subtitle={ACCOUNT_WORDS.gapMoveSub}
              onClick={onMoveMoney}
            />
          )}
        </ActionGroup>
      </div>
      <ModalFooterActions
        note={ACCOUNT_WORDS.gapUseNote}
        rightActions={
          <Button type='button' onClick={onAccept}>
            {ACCOUNT_WORDS.gapUse}
          </Button>
        }
      />
    </div>
  );
}

export default AccountGapView;
