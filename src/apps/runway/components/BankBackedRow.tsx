import LandingNotice from '@/components/LandingNotice';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import SensitiveValue from '@/components/SensitiveValue';
import { useAuth } from '@/hooks/useAuth';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { formatCents } from '@/utils/moneyUtils';
import { BANK_BACKED_WORDS } from '@apps/runway/constants';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { setBankBackedSeen } from '@apps/runway/store/actions/planActions';
import {
  selectBalances,
  selectDrawnBankBacking,
} from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectIsAccountsLoaded,
  selectIsMovesLoaded,
  selectIsRecordsReady,
} from '@apps/runway/store/selectors/runwaySelectors';

/** Home's one-time note once Free to Spend comes from the account balances: opens by itself on landing, says what it was, what it is, and why they differ. Gone for good once seen. */
function BankBackedRow() {
  const { user } = useAuth();
  const { isHidden } = useValuesHidden();
  const backing = useAppSelector(selectDrawnBankBacking);
  const balances = useAppSelector(selectBalances);
  const isReady = useAppSelector(
    (state) =>
      selectIsAccountsLoaded(state) &&
      selectIsMovesLoaded(state) &&
      selectIsRecordsReady(state),
  );
  const isUnseen = useAppSelector(
    (state) =>
      state.runway.plan !== null && state.runway.plan.bankBackedSeenAt === null,
  );

  const isOnHome = isReady && isUnseen && backing.isBacked;
  const afterCents = balances.freeToSpendCents;
  const beforeCents = afterCents - backing.cents;
  const gap = formatCents(Math.abs(backing.cents));
  const getGapLine = () => {
    if (isHidden) return BANK_BACKED_WORDS.hidden;
    if (backing.cents > 0) return BANK_BACKED_WORDS.more(gap);
    if (backing.cents < 0) return BANK_BACKED_WORDS.less(gap);
    return BANK_BACKED_WORDS.same;
  };

  const figure = (label: string, cents: number) => (
    <div className='flex items-baseline justify-between gap-3 px-4 py-3'>
      <span className='text-muted-foreground'>{label}</span>
      <span className='font-medium tabular-nums'>
        <SensitiveValue>{formatCents(cents)}</SensitiveValue>
      </span>
    </div>
  );

  return (
    <LandingNotice
      isDue={isOnHome}
      onSeen={async () => {
        if (!user) throw new Error(BANK_BACKED_WORDS.failed);
        await setBankBackedSeen(user.uid, await getRunwayEncryption(user.uid));
      }}
      title={BANK_BACKED_WORDS.title}
      confirmLabel={BANK_BACKED_WORDS.gotIt}
      failedMessage={BANK_BACKED_WORDS.failed}
      actions={<ValuesEyeButton />}
    >
      <div className='space-y-4 text-sm'>
        <p>{BANK_BACKED_WORDS.intro}</p>
        <div className='border-border bg-card divide-border divide-y rounded-2xl border'>
          {figure(BANK_BACKED_WORDS.before, beforeCents)}
          {figure(BANK_BACKED_WORDS.after, afterCents)}
        </div>
        <p>{getGapLine()}</p>
        {backing.hasTyped && (
          <p className='text-muted-foreground'>{BANK_BACKED_WORDS.typedNote}</p>
        )}
      </div>
    </LandingNotice>
  );
}

export default BankBackedRow;
