import SegmentedBar from '@/components/SegmentedBar';
import SensitiveValue from '@/components/SensitiveValue';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatCents } from '@/utils/moneyUtils';
import { ACCOUNT_WORDS } from '@apps/runway/constants';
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
  return (
    <div className='space-y-3'>
      <div>
        <p className='text-muted-foreground text-sm font-medium'>
          {ACCOUNT_WORDS.allMoney}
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
