import { useState } from 'react';
import {
  ArrowDown,
  ChevronRight,
  Landmark,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import BackLink from '@/components/BackLink';
import EmptyCard from '@/components/EmptyCard';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import QuestionFlow from '@/components/QuestionFlow';
import Subview from '@/components/Subview';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useQuestionFlow, type QuestionStep } from '@/hooks/useQuestionFlow';
import { useAppSelector } from '@/store';
import { BankChoiceList } from '@apps/runway/components/AccountPicker';
import AccountPill from '@apps/runway/components/AccountPill';
import AddMethodSheet from '@apps/runway/components/AddMethodSheet';
import MoneyRoutesMap from '@apps/runway/components/MoneyRoutesMap';
import PaydayRoutePicture from '@apps/runway/components/PaydayRoutePicture';
import { FORM_FLOW_WORDS, ROUTE_WORDS } from '@apps/runway/constants';
import { getMainChain, getRouteRefusal } from '@apps/runway/engine/routes';
import AccountForm from '@apps/runway/forms/AccountForm';
import { useCanLinkBank } from '@apps/runway/hooks/useCanLinkBank';
import { useMoneyRoutes } from '@apps/runway/hooks/useMoneyRoutes';
import LinkBankScreen from '@apps/runway/screens/link/LinkBankScreen';
import { selectIsAccountsLoaded } from '@apps/runway/store/selectors/runwaySelectors';
import type { MoneyRoute, OpenAccount } from '@apps/runway/types';
import { toAccountChoice } from '@apps/runway/utils/accountText';

interface MoneyRoutesScreenProps {
  onClose: () => void;
}

/** Where the person says how money moves between their own accounts; it only feeds a payday's transfer list and never moves money. */
function MoneyRoutesScreen({ onClose }: MoneyRoutesScreenProps) {
  const { accounts, routes, nameOf, addRoute, removeRoute } = useMoneyRoutes();
  const { addToast } = useToast();
  const isLoaded = useAppSelector(selectIsAccountsLoaded);
  const canLink = useCanLinkBank();
  const [isEditing, setIsEditing] = useState(false);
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
    if (!isEditing) {
      if (routes.length === 0) {
        return (
          <EmptyCard
            icon={<Repeat className='h-5 w-5' />}
            action={
              <Button type='button' onClick={() => setIsEditing(true)}>
                {ROUTE_WORDS.setRoute}
              </Button>
            }
          >
            <span className='block font-medium'>{ROUTE_WORDS.noneTitle}</span>
            <span className='block'>{ROUTE_WORDS.noneSub}</span>
          </EmptyCard>
        );
      }
      const chain = getMainChain(routes);
      return (
        <>
          <p className='text-muted-foreground text-sm'>
            {ROUTE_WORDS.subtitle}
          </p>
          <PaydayRoutePicture
            stops={chain.ids.flatMap(
              (id) => accounts.find((account) => account.id === id) ?? [],
            )}
          />
          {chain.leftOut > 0 && (
            <p className='text-muted-foreground text-sm'>
              {ROUTE_WORDS.otherRoutes(chain.leftOut)}
            </p>
          )}
          <Button
            type='button'
            variant='secondary'
            className='w-full'
            onClick={() => setIsEditing(true)}
          >
            {ROUTE_WORDS.changeRoute}
          </Button>
        </>
      );
    }
    return (
      <>
        <BackLink
          onBack={() => {
            setPickedId(null);
            setIsEditing(false);
          }}
        />
        <p className='text-lg font-medium'>{ROUTE_WORDS.lead}</p>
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
    <Subview
      title={ROUTE_WORDS.title}
      onClose={onClose}
      headerAction={<ValuesEyeButton />}
    >
      <div className='space-y-4'>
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
            accounts={accounts}
            routes={routes}
            nameOf={nameOf}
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
  accounts: readonly OpenAccount[];
  routes: readonly MoneyRoute[];
  /** The name each account goes by on this screen. */
  nameOf: (accountId: string) => string;
  initialFrom: string;
  onClose: () => void;
  onAdd: (fromAccountId: string, toAccountId: string) => void;
}

/** Two questions instead of the map, each a list of the accounts: the way in for a screen reader or a keyboard. */
function AddRouteSheet({
  accounts,
  routes,
  nameOf,
  initialFrom,
  onClose,
  onAdd,
}: AddRouteSheetProps) {
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState('');
  const requestClose = useDiscardGuard({
    isDirty: from !== initialFrom || to !== '',
    onClose,
    title: ROUTE_WORDS.discardTitle,
    message: ROUTE_WORDS.discardMessage,
  });
  const steps: QuestionStep[] = [
    {
      id: 'from',
      title: ROUTE_WORDS.fromTitle,
      summaryLabel: ROUTE_WORDS.from,
      summaryValue: nameOf(from),
      isAnswered: from !== '',
      blocker: ROUTE_WORDS.needFrom,
      render: ({ moveOn }) => (
        <BankChoiceList
          label={ROUTE_WORDS.fromTitle}
          choices={accounts.map(toAccountChoice)}
          value={from}
          onChange={(value) => {
            setFrom(value);
            if (value === to) setTo('');
            moveOn();
          }}
        />
      ),
    },
    {
      id: 'to',
      title: ROUTE_WORDS.toTitle,
      summaryLabel: ROUTE_WORDS.to,
      summaryValue: nameOf(to),
      isAnswered: to !== '',
      blocker: ROUTE_WORDS.needTo,
      render: ({ moveOn }) => (
        <BankChoiceList
          label={ROUTE_WORDS.toTitle}
          choices={accounts
            .filter((account) => account.id !== from)
            .map(toAccountChoice)}
          value={to}
          onChange={(value) => {
            setTo(value);
            moveOn();
          }}
        />
      ),
    },
  ];
  const questions = useQuestionFlow({
    steps,
    foldAnswered: initialFrom !== '',
  });
  const isAsking = !questions.hasReviewed;
  const refusal =
    from === '' || to === '' ? null : getRouteRefusal(routes, from, to);
  const note = isAsking
    ? questions.blocker
    : from === '' || to === ''
      ? ROUTE_WORDS.needBoth
      : refusal === null
        ? null
        : ROUTE_WORDS.refusals[refusal];

  return (
    <FormSheet isOpen onClose={requestClose} title={ROUTE_WORDS.addTitle}>
      <div className='space-y-5'>
        <QuestionFlow flow={questions} />
        <ModalFooterActions
          note={note}
          cancelAction={
            <Button type='button' variant='secondary' onClick={requestClose}>
              {ROUTE_WORDS.cancel}
            </Button>
          }
          rightActions={
            isAsking ? (
              <Button
                type='button'
                disabled={!questions.open?.isAnswered}
                onClick={questions.advance}
              >
                {FORM_FLOW_WORDS.next}
              </Button>
            ) : (
              <Button
                type='button'
                disabled={note !== null}
                onClick={() => onAdd(from, to)}
              >
                {ROUTE_WORDS.add}
              </Button>
            )
          }
        />
      </div>
    </FormSheet>
  );
}

export default MoneyRoutesScreen;
