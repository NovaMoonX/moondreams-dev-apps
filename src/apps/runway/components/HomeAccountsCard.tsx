import { useState, useLayoutEffect } from 'react';
import { Landmark } from 'lucide-react';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { clearReturn, readReturn } from '@/hooks/useBackHistory';
import FeatureOffer from '@/components/FeatureOffer';
import SectionHeader from '@/components/SectionHeader';
import ShowMoreButton from '@/components/ShowMoreButton';
import { useAuth } from '@/hooks/useAuth';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import AccountRow from '@apps/runway/components/AccountRow';
import AccountSheets, {
  type OpenedAccount,
} from '@apps/runway/components/AccountSheets';
import { HOME_ACCOUNTS_WORDS } from '@apps/runway/constants';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { setAccountsPrompt } from '@apps/runway/store/actions/planActions';
import {
  selectAccounts,
  selectIsAccountsLoaded,
  selectMainAccountId,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly } from '@apps/runway/types';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import { selectAccountGaps } from '@apps/runway/store/selectors/accountGapSelectors';

interface HomeAccountsCardProps {
  today: DateOnly;
}

const RETURN_KEY = 'runway-home-account';
/** Home's accounts: one row per open account with its balance and how fresh it is, and a door to manage them; with none, an offer to add accounts that folds to one line once put off. */
function HomeAccountsCard({ today }: HomeAccountsCardProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { openMoreEntry } = useRunwayUrlState();
  const isLoaded = useAppSelector(selectIsAccountsLoaded);
  const accounts = useAppSelector(selectAccounts);
  const gaps = useAppSelector((state) => selectAccountGaps(state, today));
  const mainAccountId = useAppSelector(selectMainAccountId);
  const choice = useAppSelector((state) => state.runway.plan?.accountsPrompt);
  const [open, setOpen] = useState<OpenedAccount | null>(() =>
    readReturn<OpenedAccount>(RETURN_KEY),
  );
  useLayoutEffect(() => clearReturn(RETURN_KEY), []);
  const [isBusy, setIsBusy] = useState(false);

  if (!isLoaded) return null;

  if (accounts.length === 0) {
    const putOff = async () => {
      if (!user || isBusy) return;
      setIsBusy(true);
      try {
        await setAccountsPrompt(
          user.uid,
          await getRunwayEncryption(user.uid),
          'later',
        );
      } catch (putOffError) {
        console.error('Putting off the accounts offer failed', putOffError);
        addToast({
          title: HOME_ACCOUNTS_WORDS.offerLaterFailed,
          description: getErrorMessage(putOffError, ''),
          type: 'error',
        });
      } finally {
        setIsBusy(false);
      }
    };
    return (
      <FeatureOffer
        title={HOME_ACCOUNTS_WORDS.offerTitle}
        body={HOME_ACCOUNTS_WORDS.offerBody}
        actionLabel={HOME_ACCOUNTS_WORDS.offerAction}
        laterLabel={HOME_ACCOUNTS_WORDS.offerLater}
        isBusy={isBusy}
        onAction={() => openMoreEntry('accounts')}
        onLater={() => void putOff()}
        folded={{
          isFolded: choice != null,
          icon: <Landmark />,
          label: HOME_ACCOUNTS_WORDS.offerRow,
          subtitle: HOME_ACCOUNTS_WORDS.offerRowSub,
        }}
      />
    );
  }

  return (
    <div className='space-y-2'>
      <SectionHeader
        title={HOME_ACCOUNTS_WORDS.title}
        action={
          <ShowMoreButton
            isHeaderAction
            onClick={() => openMoreEntry('accounts')}
          >
            {HOME_ACCOUNTS_WORDS.manage}
          </ShowMoreButton>
        }
      />
      <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
        {accounts.map((account) => (
          <AccountRow
            key={account.id}
            account={account}
            gapCents={gaps[account.id] ?? 0}
            isMain={account.id === mainAccountId}
            onOpen={() => setOpen({ accountId: account.id, view: 'menu' })}
          />
        ))}
      </ul>
      <AccountSheets
        accounts={accounts}
        open={open}
        onChange={setOpen}
        returnKey={RETURN_KEY}
      />
    </div>
  );
}

export default HomeAccountsCard;
