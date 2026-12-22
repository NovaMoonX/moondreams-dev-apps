import { useState } from 'react';
import { Landmark, Plus, Signpost } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import EmptyCard from '@/components/EmptyCard';
import FloatingAction from '@/components/FloatingAction';
import SearchInput from '@/components/SearchInput';
import SectionDivider from '@/components/SectionDivider';
import Subview from '@/components/Subview';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import AccountRow from '@apps/runway/components/AccountRow';
import AccountsTotal from '@apps/runway/components/AccountsTotal';
import AccountSheets, {
  type OpenedAccount,
} from '@apps/runway/components/AccountSheets';
import {
  ACCOUNT_WORDS,
  ROUTE_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
} from '@apps/runway/constants';
import { getMainChain } from '@apps/runway/engine/routes';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import MainAccountSheet from '@apps/runway/components/MainAccountSheet';
import AddMethodSheet from '@apps/runway/components/AddMethodSheet';
import { useCanLinkBank } from '@apps/runway/hooks/useCanLinkBank';
import LinkBankScreen from '@apps/runway/screens/link/LinkBankScreen';
import AccountForm from '@apps/runway/forms/AccountForm';
import {
  selectAccounts,
  selectIsAccountsLoaded,
  selectOpenRoutes,
  selectMainAccountId,
} from '@apps/runway/store/selectors/runwaySelectors';
import { selectAccountGaps } from '@apps/runway/store/selectors/accountGapSelectors';

interface AccountsScreenProps {
  onClose: () => void;
}

/** The main account, then every open account, what it holds and which goals, envelopes and bills sit in it; opened from More at every level. */
function AccountsScreen({ onClose }: AccountsScreenProps) {
  const accounts = useAppSelector(selectAccounts);
  const today = todayAsUtcDate(useNow(60_000));
  const gaps = useAppSelector((state) => selectAccountGaps(state, today));
  const isLoaded = useAppSelector(selectIsAccountsLoaded);
  const routes = useAppSelector(selectOpenRoutes);
  const { openRoutes } = useRunwayUrlState();
  const mainAccountId = useAppSelector(selectMainAccountId);
  const [isPickingMain, setIsPickingMain] = useState(false);
  const [query, setQuery] = useState('');
  const [formKey, setFormKey] = useState<number | null>(null);
  const [open, setOpen] = useState<OpenedAccount | null>(null);
  const canLink = useCanLinkBank();
  const [addStep, setAddStep] = useState<'pick' | 'link' | null>(null);

  const startAdding = () =>
    canLink ? setAddStep('pick') : setFormKey((current) => (current ?? 0) + 1);

  const needle = query.trim().toLowerCase();
  const visible =
    needle === ''
      ? accounts
      : accounts.filter((account) =>
          `${account.name} ${account.institution}`
            .toLowerCase()
            .includes(needle),
        );

  const getBody = () => {
    if (!isLoaded) {
      return (
        <p className='text-muted-foreground text-sm' role='status'>
          {ACCOUNT_WORDS.loading}
        </p>
      );
    }
    if (accounts.length === 0) {
      return (
        <EmptyCard
          icon={<Landmark className='h-5 w-5' />}
          action={
            <div className='flex flex-wrap gap-2'>
              <Button type='button' onClick={startAdding}>
                {ACCOUNT_WORDS.add}
              </Button>
              {canLink && (
                <Button
                  type='button'
                  variant='secondary'
                  onClick={() => setAddStep('link')}
                >
                  {ACCOUNT_WORDS.linkBank}
                </Button>
              )}
            </div>
          }
        >
          {ACCOUNT_WORDS.emptyTitle}
        </EmptyCard>
      );
    }
    const chain = getMainChain(routes);
    const names = chain.ids.map(
      (id) => accounts.find((account) => account.id === id)?.name ?? '',
    );
    return (
      <>
        <AccountsTotal
          accounts={accounts}
          onOpen={(accountId) => setOpen({ accountId, view: 'menu' })}
        />
        {accounts.length >= RUNWAY_SEARCH_THRESHOLD && (
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={ACCOUNT_WORDS.searchPlaceholder}
          />
        )}
        {visible.length === 0 ? (
          <p className='text-muted-foreground text-sm'>
            {ACCOUNT_WORDS.searchEmpty}
          </p>
        ) : (
          [...new Set(visible.map((account) => account.institution))].map(
            (bank) => (
              <div key={bank} className='space-y-2'>
                <SectionDivider label={bank} />
                <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                  {visible
                    .filter((account) => account.institution === bank)
                    .map((account) => (
                      <AccountRow
                        key={account.id}
                        account={account}
                        gapCents={gaps[account.id] ?? 0}
                        isMain={account.id === mainAccountId}
                        onOpen={() =>
                          setOpen({ accountId: account.id, view: 'menu' })
                        }
                      />
                    ))}
                </ul>
              </div>
            ),
          )
        )}
        <ActionGroup>
          <ActionRow
            isGrouped
            hasChevron
            icon={<Landmark />}
            label={ACCOUNT_WORDS.mainRow(
              accounts.find((account) => account.id === mainAccountId)?.name ??
                null,
            )}
            subtitle={ACCOUNT_WORDS.mainRowSub}
            onClick={() => setIsPickingMain(true)}
          />
          <ActionRow
            isGrouped
            hasChevron
            icon={<Signpost />}
            label={ROUTE_WORDS.doorRow}
            subtitle={
              routes.length === 0
                ? ROUTE_WORDS.doorNotSet
                : ROUTE_WORDS.chain(names, chain.leftOut)
            }
            onClick={openRoutes}
          />
        </ActionGroup>
      </>
    );
  };

  return (
    <Subview
      title={ACCOUNT_WORDS.sectionTitle}
      onClose={onClose}
      headerAction={<ValuesEyeButton />}
    >
      <div className='space-y-4'>
        {getBody()}
        {isLoaded && accounts.length > 0 && (
          <FloatingAction
            isInSubview
            label={ACCOUNT_WORDS.add}
            icon={<Plus className='h-5 w-5' aria-hidden='true' />}
            onClick={startAdding}
          />
        )}
        {addStep === 'pick' && (
          <AddMethodSheet
            kind='account'
            onClose={() => setAddStep(null)}
            onLink={() => setAddStep('link')}
            onManual={() => {
              setAddStep(null);
              setFormKey((current) => (current ?? 0) + 1);
            }}
          />
        )}
        {addStep === 'link' && (
          <LinkBankScreen onClose={() => setAddStep(null)} />
        )}
        {formKey !== null && (
          <AccountForm key={formKey} isOpen onClose={() => setFormKey(null)} />
        )}
        {isPickingMain && (
          <MainAccountSheet onClose={() => setIsPickingMain(false)} />
        )}
        <AccountSheets accounts={accounts} open={open} onChange={setOpen} />
      </div>
    </Subview>
  );
}

export default AccountsScreen;
