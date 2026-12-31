// Generated from src/apps/runway/engine/accounts.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { dayInZone } from './dates.js';
import { cleanBankName } from './openDocs.js';
import type {
  Cents,
  OpenAccount,
  OpenAccountBalance,
} from '../runwayTypes.js';

const toInstitutionKey = (name: string) =>
  cleanBankName(name)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/** Whether two accounts are at one institution, which is when a transfer between them can carry a memo code; an unnamed institution on either side is not the same. */
export const isSameBank = (
  a: Pick<OpenAccount, 'institution'> | undefined,
  b: Pick<OpenAccount, 'institution'> | undefined,
) => {
  const key = toInstitutionKey(a?.institution ?? '');
  return key !== '' && key === toInstitutionKey(b?.institution ?? '');
};

/** Whether two accounts, by id, are at one institution; an id not in the list is not. */
export const areSameBank = (
  accounts: readonly Pick<OpenAccount, 'id' | 'institution'>[],
  fromId: string | null,
  toId: string,
) =>
  fromId !== null &&
  isSameBank(
    accounts.find((account) => account.id === fromId),
    accounts.find((account) => account.id === toId),
  );

/** The name an account goes by in a sentence: its name, with the last 4 digits when another open account goes by the same name (its bank is drawn beside it). */
export const getAccountMoveName = (
  account: Pick<OpenAccount, 'id' | 'name' | 'lastFour'>,
  accounts: readonly Pick<OpenAccount, 'id' | 'name'>[],
) => {
  const isShared = accounts.some(
    (other) =>
      other.id !== account.id &&
      other.name.trim().toLowerCase() === account.name.trim().toLowerCase(),
  );
  return isShared && account.lastFour
    ? `${account.name}\u00a0••${account.lastFour}`
    : account.name;
};

/** Whether a linked account has a figure from its bank, which is then its balance. */
export const hasBankBalance = (
  account: Pick<OpenAccount, 'id' | 'linkId'>,
  balances: readonly OpenAccountBalance[],
) =>
  account.linkId !== null && balances.some((entry) => entry.id === account.id);

/** What a bank account has on hold that has not posted: its balance less what is available; 0 when none, null without a bank figure. */
export const getPendingCents = (
  bank: Pick<OpenAccountBalance, 'cents' | 'availableCents'> | undefined,
): Cents | null => {
  if (bank === undefined) return null;
  if (bank.availableCents === null) return 0;
  return Math.max(0, bank.cents - bank.availableCents);
};

/** Each linked account with a figure from its bank takes its posted balance, dated the day the bank gave it; the bank is the source of truth once linked. */
export const withBankBalances = (
  accounts: readonly OpenAccount[],
  balances: readonly OpenAccountBalance[],
  zone: string | null = null,
): OpenAccount[] => {
  const byId = new Map(balances.map((entry) => [entry.id, entry]));
  return accounts.map((account) => {
    const bank = account.linkId === null ? undefined : byId.get(account.id);
    if (bank === undefined) return account;
    return {
      ...account,
      balanceCents: bank.cents,
      balanceOn: dayInZone(bank.asOf, zone),
    };
  });
};

/** The accounts cards and bills pull from, open ones only. */
export const getPullAccounts = (accounts: readonly OpenAccount[]) =>
  accounts.filter(
    (account) => account.archivedAt === null && account.isPullAccount,
  );

/** A saved account id only while that account is open and pulled from; else null, as if never chosen. Before the accounts load, the id is kept as saved. */
export const keepPullAccountId = (
  id: string | null | undefined,
  accounts: readonly OpenAccount[],
  isLoaded = true,
) => {
  if (!isLoaded) return id ?? null;
  return id && getPullAccounts(accounts).some((a) => a.id === id) ? id : null;
};

/** A saved account id only while that account is open; else null, as if never chosen. Before the accounts load, the id is kept as saved. */
export const keepOpenAccountId = (
  id: string | null | undefined,
  accounts: readonly OpenAccount[],
  isLoaded = true,
) => {
  if (!isLoaded) return id ?? null;
  return id && accounts.some((a) => a.id === id && a.archivedAt === null)
    ? id
    : null;
};

/** The account that pays: the one named when it is an open pull account, else the plan's one pull account, else none. */
export function resolvePayFromAccountId(
  explicitId: string | null | undefined,
  accounts: readonly OpenAccount[],
): string | null {
  const explicit = keepPullAccountId(explicitId, accounts);
  if (explicit) return explicit;
  const pulls = getPullAccounts(accounts);
  return pulls.length === 1 ? pulls[0].id : null;
}

/** Each held id's one holder: when a race left an id in two accounts, the one changed last keeps it. */
export function getHolderById(
  accounts: readonly Pick<OpenAccount, 'id' | 'holds' | 'updatedAt'>[],
): Record<string, string> {
  const byRecent = [...accounts].sort((a, b) => a.updatedAt - b.updatedAt);
  return Object.fromEntries(
    byRecent.flatMap((account) => account.holds.map((id) => [id, account.id])),
  );
}

export interface AccountHoldings {
  items: { id: string; cents: Cents }[];
  heldCents: Cents;
  /** The balance less what the held items hold; null when the balance is not known. */
  unassignedCents: Cents | null;
}

/** What the goals and envelopes an account holds come to, against what it says it holds. An id with no figure holds nothing. */
export function getAccountHoldings(
  account: Pick<OpenAccount, 'holds' | 'balanceCents'>,
  balances: { byId: Record<string, Cents> },
): AccountHoldings {
  const items = account.holds.map((id) => ({
    id,
    cents: balances.byId[id] ?? 0,
  }));
  const heldCents = items.reduce((sum, item) => sum + item.cents, 0);
  return {
    items,
    heldCents,
    unassignedCents:
      account.balanceCents === null ? null : account.balanceCents - heldCents,
  };
}

const isOpenAccountId = (
  id: string | null | undefined,
  accounts: readonly Pick<OpenAccount, 'id'>[],
): id is string => id != null && accounts.some((account) => account.id === id);

/** The account the pay comes in to: the one the plan saved while it is open, else the one every pay line naming an account agrees on, else the only open account, else none. `accounts` are the open ones. */
export function getMainAccountId(
  savedId: string | null | undefined,
  accounts: readonly Pick<OpenAccount, 'id'>[],
  payLines: readonly { accountId: string | null }[],
): string | null {
  if (isOpenAccountId(savedId, accounts)) return savedId;
  const named = Array.from(
    new Set(
      payLines.flatMap((line) =>
        isOpenAccountId(line.accountId, accounts) ? [line.accountId] : [],
      ),
    ),
  );
  if (named.length === 1) return named[0];
  return named.length === 0 && accounts.length === 1 ? accounts[0].id : null;
}

/** Whether the person chose the account an item is kept in. */
export const isKeptInChosen = (
  itemId: string,
  accounts: readonly Pick<OpenAccount, 'id' | 'holds' | 'updatedAt'>[],
) => getHolderById(accounts)[itemId] !== undefined;

/** The account an item's money is kept in: the one that holds it, else the main account, else none. */
export const getKeptInAccountId = (
  itemId: string,
  accounts: readonly Pick<OpenAccount, 'id' | 'holds' | 'updatedAt'>[],
  mainAccountId: string | null,
): string | null => getHolderById(accounts)[itemId] ?? mainAccountId;

export interface AccountBreakdown {
  /** Items set aside here by choice. */
  held: { id: string; cents: Cents }[];
  /** Items counted here only because the main account is where everything unchosen goes. */
  counted: { id: string; cents: Cents }[];
  /** Free to Spend, listed on the main account only. */
  freeToSpendCents: Cents | null;
  /** The balance less everything listed; null when the balance is not known. Negative when more is planned here than the balance shows. */
  notExplainedCents: Cents | null;
}

/** Where every dollar of an account is: what it holds by choice and, for the main account, the open items nobody gave another account and Free to Spend; the rest of the balance is not explained. */
export function getAccountBreakdown(input: {
  account: Pick<OpenAccount, 'id' | 'balanceCents'>;
  held: { id: string; cents: Cents }[];
  isMain: boolean;
  openItems: { id: string; cents: Cents }[];
  holderById: Record<string, string>;
  freeToSpendCents: Cents | null;
}): AccountBreakdown {
  const counted = input.isMain
    ? input.openItems.filter(
        (item) => input.holderById[item.id] === undefined && item.cents !== 0,
      )
    : [];
  const freeToSpendCents = input.isMain ? input.freeToSpendCents : null;
  const listedCents = [...input.held, ...counted].reduce(
    (sum, item) => sum + item.cents,
    freeToSpendCents ?? 0,
  );
  return {
    held: input.held,
    counted,
    freeToSpendCents,
    notExplainedCents:
      input.account.balanceCents === null
        ? null
        : input.account.balanceCents - listedCents,
  };
}
