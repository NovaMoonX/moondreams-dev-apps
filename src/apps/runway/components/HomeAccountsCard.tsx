import { useState } from 'react';
import { Landmark } from 'lucide-react';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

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
import { getListedCards } from '@apps/runway/engine/moveTick';
import HomeCards from '@apps/runway/screens/home/HomeCards';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { setAccountsPrompt } from '@apps/runway/store/actions/planActions';
import {
  selectAccountHoldings,
  selectAccounts,
  selectAllCards,
  selectIsAccountsLoaded,
  selectMainAccountId,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly } from '@apps/runway/types';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

interface HomeAccountsCardProps {
  today: DateOnly;
}

/** Home's money places: one row per open account with its balance and how fresh it is, then, from Track, the cards under a divider in the same section; with no accounts, the cards on their own and an offer to add accounts that folds to one line once put off. */
function HomeAccountsCard({ today }: HomeAccountsCardProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { openMoreEntry } = useRunwayUrlState();
  const isLoaded = useAppSelector(selectIsAccountsLoaded);
  const accounts = useAppSelector(selectAccounts);
  const holdings = useAppSelector((state) =>
    selectAccountHoldings(state, today),
  );
  const mainAccountId = useAppSelector(selectMainAccountId);
  const choice = useAppSelector((state) => state.runway.plan?.accountsPrompt);
  const [open, setOpen] = useState<OpenedAccount | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isTrack = useAppSelector(selectLevel) !== 'plan';
  const allCards = useAppSelector(selectAllCards);
  const { reserveByCard } = useAppSelector(selectBalances);
  const hasCards =
    isTrack && getListedCards(allCards, reserveByCard).length > 0;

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
      <>
        {hasCards && <HomeCards today={today} />}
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
      </>
    );
  }

  return (
    <div className='space-y-2'>
      <SectionHeader
        title={
          hasCards
            ? HOME_ACCOUNTS_WORDS.titleWithCards
            : HOME_ACCOUNTS_WORDS.title
        }
        action={
          <ShowMoreButton
            isHeaderAction
            onClick={() => openMoreEntry('accounts')}
          >
            {HOME_ACCOUNTS_WORDS.seeAll}
          </ShowMoreButton>
        }
      />
      <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
        {accounts.map((account) => (
          <AccountRow
            key={account.id}
            account={account}
            unassignedCents={holdings[account.id]?.unassignedCents ?? null}
            isMain={account.id === mainAccountId}
            onOpen={() => setOpen({ accountId: account.id, view: 'menu' })}
          />
        ))}
      </ul>
      {hasCards && <HomeCards today={today} isInline />}
      <AccountSheets accounts={accounts} open={open} onChange={setOpen} />
    </div>
  );
}

export default HomeAccountsCard;
