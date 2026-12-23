import SegmentedBar from '@/components/SegmentedBar';
import SensitiveValue from '@/components/SensitiveValue';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { formatCents } from '@/utils/moneyUtils';
import { ACCOUNT_WORDS } from '@apps/runway/constants';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { selectCashPosition } from '@apps/runway/store/selectors/balanceSelectors';
import {
  selectAllMoneyCents,
  selectDrawnBankBacking,
} from '@apps/runway/store/selectors/billCoverSelectors';
import { selectIsLedgerReady } from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenAccount } from '@apps/runway/types';

interface AccountsTotalProps {
  accounts: readonly OpenAccount[];
  onOpen: (accountId: string) => void;
}

/** Every account's balance as one total, with how it splits between them; an account with no balance is named as left out. */
function AccountsTotal({ accounts, onOpen }: AccountsTotalProps) {
  const { isHidden, isScrambled } = useValuesHidden();
  const counted = accounts.filter((account) => account.balanceCents !== null);
  const left = accounts.filter((account) => account.balanceCents === null);
  const totalCents = counted.reduce(
    (sum, account) => sum + (account.balanceCents ?? 0),
    0,
  );
  const allCents = useAppSelector(selectAllMoneyCents);
  const isBacked = useAppSelector(selectDrawnBankBacking).isBacked;
  const isReady = useAppSelector(selectIsLedgerReady);
  const { pendingCents, startedOutCents } = useAppSelector(selectCashPosition);
  const mask = useMaskedText();
  const getJoinLine = () => {
    if (!isBacked || !isReady || totalCents === allCents) return null;
    const notCountedCents = counted
      .filter((account) => !account.countedTowardTotal)
      .reduce((sum, account) => sum + (account.balanceCents ?? 0), 0);
    const causes = [
      { cents: pendingCents, words: ACCOUNT_WORDS.stillPending },
      { cents: startedOutCents, words: ACCOUNT_WORDS.onItsWay },
      { cents: notCountedCents, words: ACCOUNT_WORDS.notCounted },
    ].filter((cause) => cause.cents > 0);
    const explained = causes.reduce((sum, cause) => sum + cause.cents, 0);
    const all = ACCOUNT_WORDS.isAllMoney(formatCents(allCents));
    return explained === totalCents - allCents
      ? [
          causes
            .map((cause) => cause.words(formatCents(cause.cents)))
            .join(', '),
          all,
        ].join(' · ')
      : all;
  };
  const joinLine = getJoinLine();
  return (
    <div className='space-y-3'>
      <div>
        <p className='text-muted-foreground text-sm font-medium'>
          {ACCOUNT_WORDS.inAccounts}
        </p>
        <p className='text-4xl font-semibold tracking-tight break-words tabular-nums'>
          {counted.length === 0 ? (
            ACCOUNT_WORDS.unknown
          ) : (
            <SensitiveValue>{formatCents(totalCents)}</SensitiveValue>
          )}
        </p>
        <p className='text-muted-foreground text-sm'>
          {left.length === 0
            ? ACCOUNT_WORDS.count(accounts.length)
            : ACCOUNT_WORDS.leftOut(
                left.map((account) => account.name).join(', '),
              )}
        </p>
        {joinLine !== null && (
          <p className='text-muted-foreground text-sm'>{mask(joinLine)}</p>
        )}
      </div>
      {counted.length > 1 && (
        <SegmentedBar
          isHidden={isHidden || isScrambled}
          parts={counted.map((account, index) => ({
            id: account.id,
            label: account.name,
            value: account.balanceCents ?? 0,
            colourIndex: index,
          }))}
          ariaLabel={ACCOUNT_WORDS.allMoneyBar}
          onSelect={(id) => {
            if (id !== null) onOpen(id);
          }}
        />
      )}
    </div>
  );
}

export default AccountsTotal;
