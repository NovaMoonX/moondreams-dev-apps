import { randomUUID } from 'node:crypto';

import type {
  BankDataProvider,
  NormalizedAccount,
  NormalizedCardStatement,
  NormalizedTransaction,
  TransactionSync,
} from './provider.js';

export const STAND_IN_LINK_TOKEN = 'fake-link-token';

const ACCOUNTS: NormalizedAccount[] = [
  {
    providerAccountId: 'stand-in-sapphire',
    name: 'Sapphire Preferred',
    kind: 'credit',
    subtype: 'credit card',
    mask: '6604',
    balanceCents: 31_275,
    balanceAsOf: null,
    availableCents: null,
    limitCents: 1_000_000,
    hasInstantBalance: true,
  },
  {
    providerAccountId: 'stand-in-checking',
    name: 'Total Checking',
    kind: 'depository',
    subtype: 'checking',
    mask: '2290',
    balanceCents: 182_640,
    balanceAsOf: null,
    availableCents: 176_215,
    limitCents: null,
    hasInstantBalance: true,
  },
];

const DAY_MS = 86_400_000;

const daysAgo = (days: number) => {
  const now = new Date();
  return (
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
    days * DAY_MS
  );
};

const transaction = (
  providerTransactionId: string,
  providerAccountId: string,
  days: number,
  amountCents: number,
  merchant: string,
  category: string | null,
  extra: Partial<NormalizedTransaction> = {},
): NormalizedTransaction => ({
  providerTransactionId,
  pendingTransactionId: null,
  providerAccountId,
  date: daysAgo(days),
  amountCents,
  merchant,
  merchantLogo: null,
  merchantDomain: null,
  merchantEntityId: null,
  bankName: null,
  category,
  isKnownBusiness: false,
  isPending: false,
  raw: {
    transaction_id: providerTransactionId,
    account_id: providerAccountId,
    amount: amountCents / 100,
    name: merchant,
    merchant_name: merchant,
    personal_finance_category: category ? { detailed: category } : null,
    pending: extra.isPending ?? false,
    stand_in: true,
  },
  ...extra,
});

const FIRST_PAGE: NormalizedTransaction[] = [
  transaction(
    'stand-in-t1',
    'stand-in-sapphire',
    3,
    5_432,
    'Trader Joe\u2019s',
    'FOOD_AND_DRINK_GROCERIES',
  ),
  transaction(
    'stand-in-t2',
    'stand-in-sapphire',
    6,
    4_110,
    'Shell',
    'TRANSPORTATION_GAS',
  ),
  transaction(
    'stand-in-t3-pending',
    'stand-in-sapphire',
    1,
    675,
    'Blue Bottle Coffee',
    'FOOD_AND_DRINK_COFFEE',
    {
      isPending: true,
    },
  ),
  transaction(
    'stand-in-t4',
    'stand-in-sapphire',
    12,
    1_549,
    'Netflix',
    'ENTERTAINMENT_TV_AND_MOVIES',
  ),
  transaction(
    'stand-in-t5',
    'stand-in-checking',
    8,
    -215_000,
    'Payroll',
    'INCOME_WAGES',
  ),
  transaction(
    'stand-in-t6',
    'stand-in-checking',
    10,
    8_820,
    'Costco',
    'GENERAL_MERCHANDISE_SUPERSTORES',
  ),
];

/** The pending coffee posts a little higher, with its pending id, and the pending one goes away. */
const POSTED_COFFEE = transaction(
  'stand-in-t3',
  'stand-in-sapphire',
  1,
  750,
  'Blue Bottle Coffee',
  'FOOD_AND_DRINK_COFFEE',
  {
    pendingTransactionId: 'stand-in-t3-pending',
  },
);

const statementFor = (providerAccountId: string): NormalizedCardStatement => ({
  providerAccountId,
  minimumCents: 3_500,
  statementCents: 41_200,
  statementOn: daysAgo(20),
  dueOn: daysAgo(-9),
  lastPaymentCents: 30_000,
  lastPaymentOn: daysAgo(30),
});

/** A bank that answers without a network, for the Functions emulator when no provider keys are set. Emulators only. */
export const standInProvider: BankDataProvider = {
  createLinkSession: async () => ({
    linkToken: STAND_IN_LINK_TOKEN,
    isCardConsentUnsupported: false,
  }),
  exchange: async () => ({
    credential: 'stand-in',
    providerItemId: `stand-in-${randomUUID()}`,
  }),
  getInstitution: async () => ({
    id: 'ins_stand_in',
    name: 'Chase',
    logo: null,
    domain: 'chase.com',
  }),
  listAccounts: async () => ACCOUNTS,
  listCardStatements: async () => ({
    kind: 'ok',
    statements: ACCOUNTS.filter((account) => account.kind === 'credit').map(
      (account) => statementFor(account.providerAccountId),
    ),
  }),
  refreshTransactions: async () => undefined,
  listTransactionDetails: async () => [],
  listTransactions: async () => [],
  revoke: async () => undefined,
  syncTransactions: async (_grant, cursor) => {
    const result: TransactionSync =
      cursor === null
        ? {
            added: FIRST_PAGE,
            modified: [],
            removed: [],
            nextCursor: 'stand-in-1',
            hasMore: false,
          }
        : cursor === 'stand-in-1'
          ? {
              added: [POSTED_COFFEE],
              modified: [],
              removed: ['stand-in-t3-pending'],
              nextCursor: 'stand-in-2',
              hasMore: false,
            }
          : {
              added: [],
              modified: [],
              removed: [],
              nextCursor: cursor,
              hasMore: false,
            };
    return result;
  },
};
