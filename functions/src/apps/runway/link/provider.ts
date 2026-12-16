export const LINK_STATUSES = ['active', 'needsAttention', 'revoked'] as const;

export type AccountKind = 'depository' | 'credit' | 'other';

export interface NormalizedAccount {
  providerAccountId: string;
  name: string;
  kind: AccountKind;
  subtype: string | null;
  mask: string | null;
  /** For a credit account, what is owed, as a positive number. */
  balanceCents: number | null;
  /** When the bank last refreshed the balance; null when the provider does not say. */
  balanceAsOf: number | null;
  /** A bank account's current balance less its pending holds; null for a card or when the bank does not say. */
  availableCents: number | null;
  /** A card's credit limit; null for a bank account or when the bank does not say. */
  limitCents: number | null;
  /** False when the bank shares only a saved balance a few times a day, so a live read cannot make it newer. */
  hasInstantBalance: boolean;
}

/** A bank transaction in the shape the app uses; money out is positive, money in negative. */
export interface NormalizedTransaction {
  providerTransactionId: string;
  /** For a posted charge, the id the same charge had while it was pending. */
  pendingTransactionId: string | null;
  providerAccountId: string;
  /** Date-only: UTC midnight of the transaction's day. */
  date: number;
  amountCents: number;
  merchant: string | null;
  /** An https link to the merchant's logo; null when the provider has none. */
  merchantLogo: string | null;
  /** The merchant's website host ("netflix.com") when the provider names one, which a logo can be looked up by; never a payment processor's. */
  merchantDomain: string | null;
  /** The provider's id for the business behind the charge, which names one company whatever its name; null when it recognised none. */
  merchantEntityId: string | null;
  /** The bank's own description of the charge, when it differs from `merchant`; null otherwise. */
  bankName: string | null;
  /** The provider's detailed kind of place (`FOOD_AND_DRINK_RESTAURANT`); null when it gives none. */
  category: string | null;
  /** Plaid recognised the charge as a known business under a clean name (`isKnownBusiness`); only these teach the shared merchant list. */
  isKnownBusiness: boolean;
  isPending: boolean;
  /** The provider's transaction object as it sent it (capped by `capRaw`); null when there is none. Debug evidence only, sealed before it is stored. */
  raw: Record<string, unknown> | null;
}

/** A card's latest statement as the bank reports it; every figure is null when the bank does not say. */
export interface NormalizedCardStatement {
  providerAccountId: string;
  minimumCents: number | null;
  statementCents: number | null;
  /** Date-only: UTC midnight. */
  statementOn: number | null;
  /** Date-only: UTC midnight. */
  dueOn: number | null;
  lastPaymentCents: number | null;
  /** Date-only: UTC midnight. */
  lastPaymentOn: number | null;
}

/** `needsConsent`: the person must agree to share card details; `unsupported`: this bank or provider account cannot; `notReady`: the provider has not prepared them yet. */
export type CardStatementRead =
  | { kind: 'ok'; statements: NormalizedCardStatement[] }
  | { kind: 'needsConsent' }
  | { kind: 'unsupported' }
  | { kind: 'notReady' };

export interface TransactionSync {
  added: NormalizedTransaction[];
  modified: NormalizedTransaction[];
  /** Provider transaction ids. */
  removed: string[];
  nextCursor: string;
  hasMore: boolean;
}

/** What the provider lets the server act with later; sealed before it is stored and never returned to a client. */
export interface ProviderGrant {
  credential: string;
  providerItemId: string;
}

export type ProviderErrorKind =
  'unavailable' | 'rejected' | 'needsAttention' | 'limit';

/** A provider's error code when it looks like one, so a log never holds free text. */
export const asProviderCode = (value: unknown): string | null =>
  typeof value === 'string' && /^[A-Z_]{1,64}$/.test(value) ? value : null;

/** A provider failure with a sentence that is safe to show the person, and the provider's own error code for the logs. */
export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly code: string | null;
  /** The provider's request id, the path that failed and its own sentence, masked of tokens and keys. */
  trace: {
    requestId: string | null;
    path: string | null;
    detail: string | null;
  } = {
    requestId: null,
    path: null,
    detail: null,
  };
  constructor(
    kind: ProviderErrorKind,
    message: string,
    code: string | null = null,
  ) {
    super(message);
    this.kind = kind;
    this.code = code;
  }
}

export interface ProviderInstitution {
  /** The provider's id for the bank, the same for every sign-in there. */
  id: string | null;
  name: string | null;
  logo: string | null;
  /** The bank's website host ("capitalone.com"), which a logo can be looked up by when the provider has none. */
  domain: string | null;
}

export interface TransactionDetails {
  providerTransactionId: string;
  pendingTransactionId: string | null;
  merchantLogo: string | null;
  merchantDomain: string | null;
  bankName: string | null;
}

export interface BankDataProvider {
  /** With `update`, a token that reopens an existing connection (and lets the person pick accounts again) instead of making a new one. When the bank cannot share card details, `askCardConsent` is dropped and `isCardConsentUnsupported` is true. */
  createLinkSession(
    uid: string,
    update?: {
      accessToken: string;
      accountSelection: boolean;
      askCardConsent: boolean;
    },
  ): Promise<{ linkToken: string; isCardConsentUnsupported: boolean }>;
  exchange(publicToken: string): Promise<ProviderGrant>;
  /** The institution's id, name, logo (a PNG data URL) and website host, or null when the provider cannot say. */
  getInstitution(grant: ProviderGrant): Promise<ProviderInstitution | null>;
  /** Every account under the grant, with the provider's latest balances (asked of the bank right now with `isLive`); throws `needsAttention` when it shares none. */
  listAccounts(
    grant: ProviderGrant,
    options?: { isLive: boolean },
  ): Promise<NormalizedAccount[]>;
  /** The statement details of every credit account under the grant; call only for a grant with a card linked. */
  listCardStatements(grant: ProviderGrant): Promise<CardStatementRead>;
  /** Asks the provider to check the bank for new transactions now; what it finds arrives later through the webhook. */
  refreshTransactions(grant: ProviderGrant): Promise<void>;
  revoke(grant: ProviderGrant): Promise<void>;
  /** Each transaction's merchant logo and bank name between two `YYYY-MM-DD` days, for purchases brought in before they were kept. */
  listTransactionDetails(
    grant: ProviderGrant,
    startDate: string,
    endDate: string,
  ): Promise<TransactionDetails[]>;
  /** The transactions the bank lists between two `YYYY-MM-DD` days, newest first and capped at a few thousand, as a sync would normalize them; used only to check for charges a sync never delivered. */
  listTransactions(
    grant: ProviderGrant,
    startDate: string,
    endDate: string,
  ): Promise<NormalizedTransaction[]>;
  /** One page of changes since `cursor` (null for the first sync). */
  syncTransactions(
    grant: ProviderGrant,
    cursor: string | null,
  ): Promise<TransactionSync>;
}
