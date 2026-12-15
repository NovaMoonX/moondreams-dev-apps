import { useState } from 'react';
import { ArrowDown, ChevronRight, Landmark, Plus, Trash2 } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import AppSelect from '@/components/AppSelect';
import EmptyCard from '@/components/EmptyCard';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import Subview from '@/components/Subview';
import { useAppSelector } from '@/store';
import AccountPill from '@apps/runway/components/AccountPill';
import AddMethodSheet from '@apps/runway/components/AddMethodSheet';
import MoneyRoutesMap from '@apps/runway/components/MoneyRoutesMap';
import { ROUTE_WORDS } from '@apps/runway/constants';
import { getRouteRefusal } from '@apps/runway/engine/routes';
import AccountForm from '@apps/runway/forms/AccountForm';
import { useCanLinkBank } from '@apps/runway/hooks/useCanLinkBank';
import { useMoneyRoutes } from '@apps/runway/hooks/useMoneyRoutes';
import LinkBankScreen from '@apps/runway/screens/link/LinkBankScreen';
import { selectIsAccountsLoaded } from '@apps/runway/store/selectors/runwaySelectors';
import type { MoneyRoute } from '@apps/runway/types';

interface MoneyRoutesScreenProps {
  onClose: () => void;
}

/** Where the person says how money moves between their own accounts; it only feeds a payday's transfer list and never moves money. */
function MoneyRoutesScreen({ onClose }: MoneyRoutesScreenProps) {
  const { accounts, routes, nameOf, addRoute, removeRoute } = useMoneyRoutes();
  const { addToast } = useToast();
  const isLoaded = useAppSelector(selectIsAccountsLoaded);
  const canLink = useCanLinkBank();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<MoneyRoute | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [addStep, setAddStep] = useState<'pick' | 'link' | null>(null);
  const [formKey, setFormKey] = useState<number | null>(null);

  const picked = accounts.some((account) => account.id === pickedId)
    ? pickedId
    : null;
  const removingRoute =
    removing !== null &&
    routes.some(
      (route) =>
        route.fromAccountId === removing.fromAccountId &&
        route.toAccountId === removing.toAccountId,
    )
      ? removing
      : null;

  const tapAccount = (accountId: string) => {
    if (picked === null) {
      setPickedId(accountId);
      return;
    }
    if (picked === accountId) {
      setPickedId(null);
      return;
    }
    const refusal = getRouteRefusal(routes, picked, accountId);
    setPickedId(accountId);
    if (refusal !== null) {
      addToast({ title: ROUTE_WORDS.refusals[refusal], type: 'info' });
      return;
    }
    void addRoute(picked, accountId);
  };

  const getBody = () => {
    if (!isLoaded) return null;
    if (accounts.length < 2) {
      return (
        <EmptyCard
          icon={<Landmark className='h-5 w-5' />}
          action={
            <Button
              variant='secondary'
              size='sm'
              onClick={() =>
                canLink
                  ? setAddStep('pick')
                  : setFormKey((current) => (current ?? 0) + 1)
              }
            >
              {ROUTE_WORDS.addAccount}
            </Button>
          }
        >
          <span className='block font-medium'>{ROUTE_WORDS.needTwoTitle}</span>
          <span className='block'>{ROUTE_WORDS.needTwoSub}</span>
        </EmptyCard>
      );
    }
    return (
      <>
        <p className='min-h-10 text-sm' role='status' aria-live='polite'>
          {picked === null
            ? ROUTE_WORDS.tapFirst
            : ROUTE_WORDS.tapNext(nameOf(picked))}
        </p>
        <MoneyRoutesMap
          accounts={accounts}
          routes={routes}
          selectedId={picked}
          onTapAccount={tapAccount}
          onTapEmpty={() => setPickedId(null)}
          onTapRoute={(route) => {
            setPickedId(null);
            setRemoving(route);
          }}
        />
        <div className='space-y-2'>
          <p className='text-muted-foreground text-xs'>
            {ROUTE_WORDS.rowsCaption}
          </p>
          {routes.length === 0 ? (
            <p className='text-muted-foreground text-sm'>
              {ROUTE_WORDS.rowsEmpty}
            </p>
          ) : (
            <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
              {routes.map((route) => {
                const from = accounts.find(
                  (account) => account.id === route.fromAccountId,
                );
                const to = accounts.find(
                  (account) => account.id === route.toAccountId,
                );
                if (!from || !to) return null;
                return (
                  <li key={`${route.fromAccountId}>${route.toAccountId}`}>
                    <Button
                      variant='tertiary'
                      className='text-foreground! h-auto w-full justify-start gap-2 rounded-none px-3! py-2.5! font-normal'
                      aria-label={ROUTE_WORDS.routeName(
                        nameOf(from.id),
                        nameOf(to.id),
                      )}
                      onClick={() => setRemoving(route)}
                    >
                      <span className='flex min-w-0 flex-1 flex-col items-start'>
                        <AccountPill
                          account={from}
                          label={nameOf(from.id)}
                          className='w-full max-w-64'
                        />
                        <ArrowDown
                          className='text-muted-foreground my-0.5 ml-3.5 size-4 shrink-0'
                          aria-hidden='true'
                        />
                        <AccountPill
                          account={to}
                          label={nameOf(to.id)}
                          className='w-full max-w-64'
                        />
                      </span>
                      <ChevronRight
                        className='text-muted-foreground size-4 shrink-0'
                        aria-hidden='true'
                      />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
          <Button
            variant='secondary'
            className='w-full'
            onClick={() => setIsAdding(true)}
          >
            <Plus className='h-4 w-4' aria-hidden='true' />
            {ROUTE_WORDS.addRoute}
          </Button>
        </div>
      </>
    );
  };

  return (
    <Subview title={ROUTE_WORDS.title} onClose={onClose}>
      <div className='space-y-4'>
        {isLoaded && accounts.length >= 2 && (
          <div className='space-y-1'>
            <p className='text-lg font-medium'>{ROUTE_WORDS.lead}</p>
            <p className='text-muted-foreground text-sm'>
              {ROUTE_WORDS.subtitle}
            </p>
          </div>
        )}
        {getBody()}
        {removingRoute !== null && (
          <FormSheet
            isOpen
            isDrawerWhenShort
            onClose={() => setRemoving(null)}
            title={ROUTE_WORDS.routeName(
              nameOf(removingRoute.fromAccountId),
              nameOf(removingRoute.toAccountId),
            )}
          >
            <ActionGroup>
              <ActionRow
                isGrouped
                isDestructive
                icon={<Trash2 />}
                label={ROUTE_WORDS.removeRow}
                subtitle={ROUTE_WORDS.removeSub}
                onClick={() => {
                  setRemoving(null);
                  void removeRoute(removingRoute);
                }}
              />
            </ActionGroup>
          </FormSheet>
        )}
        {isAdding && (
          <AddRouteSheet
            accounts={accounts.map((account) => ({
              id: account.id,
              name: nameOf(account.id),
            }))}
            routes={routes}
            initialFrom={picked ?? ''}
            onClose={() => setIsAdding(false)}
            onAdd={(from, to) => {
              setIsAdding(false);
              void addRoute(from, to);
            }}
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
      </div>
    </Subview>
  );
}

interface AddRouteSheetProps {
  accounts: readonly { id: string; name: string }[];
  routes: readonly MoneyRoute[];
  initialFrom: string;
  onClose: () => void;
  onAdd: (fromAccountId: string, toAccountId: string) => void;
}

/** Two pickers instead of the map: the way in for a screen reader or a keyboard. */
function AddRouteSheet({
  accounts,
  routes,
  initialFrom,
  onClose,
  onAdd,
}: AddRouteSheetProps) {
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState('');
  const options = accounts.map((account) => ({
    value: account.id,
    text: account.name,
  }));
  const refusal =
    from === '' || to === '' ? null : getRouteRefusal(routes, from, to);
  const note =
    from === '' || to === ''
      ? ROUTE_WORDS.needBoth
      : refusal === null
        ? null
        : ROUTE_WORDS.refusals[refusal];

  return (
    <FormSheet isOpen onClose={onClose} title={ROUTE_WORDS.addTitle}>
      <div className='space-y-4'>
        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs'>{ROUTE_WORDS.from}</p>
          <AppSelect
            aria-label={ROUTE_WORDS.from}
            options={options}
            value={from}
            placeholder={ROUTE_WORDS.pick}
            onChange={setFrom}
          />
        </div>
        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs'>{ROUTE_WORDS.to}</p>
          <AppSelect
            aria-label={ROUTE_WORDS.to}
            options={options}
            value={to}
            placeholder={ROUTE_WORDS.pick}
            onChange={setTo}
          />
        </div>
        <ModalFooterActions
          note={note}
          cancelAction={
            <Button type='button' variant='secondary' onClick={onClose}>
              {ROUTE_WORDS.cancel}
            </Button>
          }
          rightActions={
            <Button
              type='button'
              disabled={note !== null}
              onClick={() => onAdd(from, to)}
            >
              {ROUTE_WORDS.add}
            </Button>
          }
        />
      </div>
    </FormSheet>
  );
}

export default MoneyRoutesScreen;
