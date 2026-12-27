import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@moondreamsdev/dreamer-ui/providers';

import { ActionModalProvider } from '@/contexts/ActionModalContext';
import { AuthContext, type AuthContextValue } from '@/hooks/useAuth';
import { store as appStore, type RootState } from '@/store';
import { toFiguresInput } from '@apps/runway/engine/figures';
import {
  RunwayUrlStateContext,
  type RunwayUrlState,
} from '@apps/runway/useRunwayUrlState';
import BillRow, { BillSheet } from '@apps/runway/components/BillRow';
import BillFillView from '@apps/runway/components/BillFillView';
import ItemSheet from '@apps/runway/components/ItemSheet';
import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import { getPaymentFill } from '@apps/runway/utils/billFill';
import BillsScreen from '@apps/runway/screens/plan/BillsScreen';
import ByPriorityView from '@apps/runway/screens/plan/ByPriorityView';
import EnvelopesScreen from '@apps/runway/screens/plan/EnvelopesScreen';
import GoalsScreen from '@apps/runway/screens/plan/GoalsScreen';
import HorizonScreen from '@apps/runway/screens/plan/HorizonScreen';
import HorizonSheet from '@apps/runway/screens/plan/HorizonSheet';
import {
  selectBillPayments,
  selectBills,
} from '@apps/runway/store/selectors/runwaySelectors';

const DAY_MS = 86_400_000;
const d = (month: number, day: number) =>
  Date.UTC(month >= 11 ? 2026 : 2027, month - 1, day);
const TODAY = d(12, 20);
const start = d(12, 1);
const exact = (cents: number) => ({ lowCents: cents, highCents: cents });
const never = { kind: 'never', onDate: null, afterCount: null };

export const SHORT_KINDS = ['bill', 'envelope', 'goal', 'horizon'] as const;
export type ShortKind = (typeof SHORT_KINDS)[number];

const item = (id: string, kind: string, parentId: string | null = null) => ({
  id,
  kind,
  parentId,
  createdAt: start,
  endedAt: null,
  archivedAt: null,
  heldReleasedOn: null,
  becameItemId: null,
});

const version = (itemId: string, kind: string, payload: object) => ({
  id: `v_${itemId}`,
  itemId,
  kind,
  createdAt: start,
  effectiveFrom: start,
  effectiveUntil: null,
  payload,
});

const common = (name: string, priority: string, orderIndex: number) => ({
  name,
  emoji: null,
  priority,
  orderIndex,
  stanceOverride: null,
  groupId: null,
});

/** One plan whose items differ only in an amount, so the named one runs short. */
const stateFor = (short: ShortKind | null, isLate: boolean) => {
  const amount = (kind: ShortKind, healthy: number) =>
    short === kind ? 9_000_000 : healthy;
  const items = [
    item('rent', 'bill'),
    item('food', 'envelope'),
    item('trip', 'goal'),
    item('car', 'horizon'),
    item('job', 'source'),
    item('line', 'payLine', 'job'),
  ];
  const versions = [
    version('rent', 'bill', {
      ...common('Rent', 'must', 1),
      amount: exact(amount('bill', 120_000)),
      timing: {
        kind: 'date',
        // Anchored a month back, its Dec 1st payment is late.
        schedule: {
          kind: 'monthly',
          anchor: isLate ? d(12, 1) : d(1, 1),
          monthDays: [1],
        },
      },
      ending: never,
      fundedBy: { kind: 'suggested' },
      payOnDay: null,
    }),
    version('food', 'envelope', {
      ...common('Groceries', 'must', 2),
      funding: {
        amount: { kind: 'exact', cents: amount('envelope', 5_000) },
        cadence: { kind: 'everyIncomeDay' },
      },
      maxCents: null,
      refillBelow: null,
      ending: never,
      extras: [],
    }),
    version('trip', 'goal', {
      ...common('Bike trip', 'want', 3),
      targetCents: amount('goal', 20_000),
      targetDate: d(8, 1),
      funding: {
        amount: { kind: 'exact', cents: 5_000 },
        cadence: { kind: 'everyIncomeDay' },
      },
      accountId: null,
      extras: [],
    }),
    version('car', 'horizon', {
      name: 'Bike repair',
      emoji: null,
      priority: 'should',
      orderIndex: 4,
      happensOn: d(2, 1),
      happensUntil: null,
      rest: { kind: 'pays' },
      note: null,
      stateMoney: null,
      goalId: null,
      state: 'open',
      stateOn: null,
      costs: [
        {
          id: 'frame',
          name: 'New frame',
          amount: exact(amount('horizon', 3_000)),
          schedule: { kind: 'once', anchor: d(1, 28), monthDays: [] },
          priority: null,
          isOutside: false,
          ending: never,
          becameBillId: null,
          payOnDay: null,
          paidByCardId: null,
          pricedOn: null,
          endsAfter: null,
          becameBillOn: null,
          note: null,
          hasNoDate: false,
        },
      ],
      links: [],
    }),
    version('job', 'source', { name: 'Job', pairings: [] }),
    version('line', 'payLine', {
      name: 'Pay',
      accountId: null,
      schedule: { kind: 'monthly', anchor: d(12, 28), monthDays: [28] },
      amount: exact(600_000),
      ending: never,
      stanceOverride: null,
      pairings: [],
    }),
  ];
  const input = toFiguresInput({
    today: TODAY,
    zone: null,
    plan: { startDate: start, stance: 'conservative', trackingPeriods: [] },
    items,
    versions,
    days: [],
    records: [],
    moves: [
      {
        id: 'start',
        kind: 'start',
        date: start,
        refId: null,
        reversesMoveId: null,
        createdAt: start,
        payload: { amountCents: 500_000, holding: 'money' },
      },
    ],
    purchases: [],
    needsHome: [],
    cards: [],
    savedAccounts: [],
    accountBalances: [],
    startedPayments: [],
    closing: null,
  } as unknown as Parameters<typeof toFiguresInput>[0]);
  const base = appStore.getState();
  const result = {
    ...base,
    runway: {
      ...base.runway,
      ...input,
      isItemsLoaded: true,
      isVersionsLoaded: true,
      isCardsLoaded: true,
      shown: { from: start, closing: null, startDate: start },
      recordsFor: '',
      links: [],
      matchKeys: {},
      matchSources: {},
      closingFor: 'none',
      loadDay: TODAY,
      failedRebuild: null,
    },
  };
  return result as unknown as RootState;
};

/** The address as it stands on arrival: nothing asked to open, and no tap ever comes. */
const ADDRESS = new Proxy(
  { openItem: null, addRequest: null, isUndatedBillsOnly: false },
  {
    get: (known, key) =>
      key in known ? known[key as keyof typeof known] : () => undefined,
  },
) as unknown as RunwayUrlState;

const SIGNED_IN = {
  user: { uid: 'owner' },
  loading: false,
  isAdmin: false,
  rememberedAccounts: [],
} as unknown as AuthContextValue;

const drawWith = (state: ReturnType<typeof stateFor>, node: ReactNode) => {
  const store = configureStore({
    reducer: (current = state) => current,
    preloadedState: state,
    middleware: (defaults) =>
      defaults({ serializableCheck: false, immutableCheck: false }),
  });
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <Provider store={store}>
        <AuthContext.Provider value={SIGNED_IN}>
          <MemoryRouter>
            <ToastProvider>
              <ActionModalProvider>
                <RunwayUrlStateContext.Provider value={ADDRESS}>
                  {node}
                </RunwayUrlStateContext.Provider>
              </ActionModalProvider>
            </ToastProvider>
          </MemoryRouter>
        </AuthContext.Provider>
      </Provider>
    </QueryClientProvider>,
  );
};

/** The "How it fills up" view a bill's sheet swaps in. */
function BillFill() {
  const lookahead = useDeferredLookahead(TODAY, true);
  const facts = useBillFillFacts(TODAY, lookahead);
  const payment = facts.payments.rent?.find((due) => due.paid === null);
  const fill = payment ? getPaymentFill('rent', payment, facts) : null;
  if (!fill) return null;
  return (
    <BillFillView
      fill={fill}
      once={null}
      onBack={() => undefined}
      markPaid={{ label: 'Mark paid', onMark: () => undefined }}
    />
  );
}

/** Every view and item sheet as drawn while amounts are hidden, with the named item short. */
export function drawHidden(short: ShortKind | null, isLate = false) {
  const state = stateFor(short, isLate);
  const bill = selectBills(state, TODAY)[0];
  const payment =
    selectBillPayments(state, TODAY).rent.find((due) => due.dueOn >= TODAY) ??
    null;
  const horizon = state.runway.versions.find((entry) => entry.itemId === 'car');
  const noop = () => undefined;
  const nodes: Record<string, ReactNode> = {
    'By priority': <ByPriorityView />,
    Bills: <BillsScreen />,
    Envelopes: <EnvelopesScreen />,
    Goals: <GoalsScreen />,
    Horizon: <HorizonScreen />,
    'bill row': (
      <ul>
        <BillRow
          bill={bill.version.payload}
          itemId='rent'
          payment={payment}
          planStance='conservative'
          today={TODAY}
        />
      </ul>
    ),
    'bill fill sheet': <BillFill />,
    'bill sheet': (
      <BillSheet
        billId='rent'
        bill={bill.version.payload}
        payment={payment}
        planStance='conservative'
        today={TODAY}
        onClose={noop}
      />
    ),
    'envelope sheet': (
      <ItemSheet itemId='food' kind='envelope' today={TODAY} onClose={noop} />
    ),
    'goal sheet': (
      <ItemSheet itemId='trip' kind='goal' today={TODAY} onClose={noop} />
    ),
    'horizon sheet': (
      <HorizonSheet
        itemId='car'
        horizon={horizon?.payload as never}
        today={TODAY}
        stance='conservative'
        onClose={noop}
      />
    ),
  };
  return Object.fromEntries(
    Object.entries(nodes).map(([name, node]) => [name, drawWith(state, node)]),
  );
}

export const NOW = TODAY + DAY_MS / 2;
