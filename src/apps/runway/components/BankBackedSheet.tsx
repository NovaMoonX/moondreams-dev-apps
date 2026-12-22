import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import DetailSheet from '@/components/DetailSheet';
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

/** What changed when Free to Spend started coming from the account balances; closing it marks it read. */
function BankBackedSheet({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { isHidden } = useValuesHidden();
  const backing = useAppSelector(selectDrawnBankBacking);
  const balances = useAppSelector(selectBalances);

  const close = async () => {
    onClose();
    if (!user) return;
    try {
      await setBankBackedSeen(user.uid, await getRunwayEncryption(user.uid));
    } catch (error) {
      console.error('Marking the bank change read failed', error);
      addToast({ title: BANK_BACKED_WORDS.failed, type: 'error' });
    }
  };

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
    <DetailSheet
      isOpen
      onClose={() => void close()}
      title={BANK_BACKED_WORDS.title}
      actions={<ValuesEyeButton />}
      footer={
        <div className='flex justify-end p-4'>
          <Button type='button' onClick={() => void close()}>
            {BANK_BACKED_WORDS.gotIt}
          </Button>
        </div>
      }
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
    </DetailSheet>
  );
}

export default BankBackedSheet;
