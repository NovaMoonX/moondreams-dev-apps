// Generated from src/apps/runway/engine/cash.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import {
  getHolderById,
  hasBankBalance,
  resolvePayFromAccountId,
} from './accounts.js';
import type { Balances } from './balances.js';
import type { BankOwed } from './cards.js';
import type {
  Cents,
  DateOnly,
  OpenAccount,
  OpenAccountBalance,
  OpenCard,
  OpenPurchase,
} from '../runwayTypes.js';

export interface CashPositionInput {
  /** Every account, archived and uncounted ones included, so a goal's holder is found. */
  accounts: readonly OpenAccount[];
  /** What the bank last said each linked account holds, by account id. */
  bankBalances: Readonly<Record<string, Cents>>;
  balances: Pick<
    Balances,
    | 'assignedByItem'
    | 'assignedToBillsCents'
    | 'assignedToHorizonCents'
    | 'assignedToCardsCents'
    | 'assignedToEnvelopesCents'
  >;
  /** The goals whose money the balances count (open, not released). */
  goalIds: readonly string[];
  /** Every envelope, so one held by an account left out is not taken off the cash that counts. */
  envelopeIds: readonly string[];
  purchases: readonly (Pick<
    OpenPurchase,
    'source' | 'status' | 'amountCents' | 'accountId'
  > & { id?: string; emailWaiting?: boolean | null })[];
  /** Emailed purchases whose bank charge is already here (`findEmailTwins`): the charge counts, so the emailed one does not. */
  twinnedEmailIds?: ReadonlySet<string>;
  /** Money for a started card payment that is still in an account though the card no longer asks for it (`getStartedOut`). */
  startedOut?: readonly StartedOut[];
}

/** A started card payment's money that its account still holds and its card's figure no longer covers. */
export interface StartedOut {
  cardId: string;
  accountId: string;
  cents: Cents;
}

/** What started payments still have to take out of the accounts whose balance the bank sends, beyond what each card already holds back: all of a payment the card shows and the account doesn't, and for one neither shows, what is more than the card owes (its balance can drop before its credit is listed). */
export const getStartedOut = (
  bankOwed: Readonly<Record<string, BankOwed>>,
  cards: readonly Pick<OpenCard, 'id' | 'payFromAccountId'>[],
  accounts: readonly OpenAccount[],
  bankBalances: readonly OpenAccountBalance[],
): StartedOut[] =>
  Object.entries(bankOwed).flatMap(([cardId, owed]) => {
    const accountId = resolvePayFromAccountId(
      cards.find((card) => card.id === cardId)?.payFromAccountId,
      accounts,
    );
    const account = accounts.find((entry) => entry.id === accountId);
    const landedCents = owed.landedNotLeft.reduce(
      (sum, payment) => sum + payment.amountCents,
      0,
    );
    const waitingCents = owed.waiting
      .filter((entry) => !entry.hasLeft && !entry.hasOtherLanded)
      .reduce((sum, entry) => sum + entry.payment.amountCents, 0);
    const cents =
      landedCents + Math.max(0, waitingCents - Math.max(0, owed.heldCents));
    return account !== undefined &&
      hasBankBalance(account, bankBalances) &&
      account.archivedAt === null &&
      account.countedTowardTotal &&
      cents > 0
      ? [{ cardId, accountId: account.id, cents }]
      : [];
  });

export interface CashAccount {
  id: string;
  name: string;
  /** The bank's figure for a linked account, else the typed one; null when neither is known. */
  cents: Cents | null;
  isBank: boolean;
  balanceOn: DateOnly | null;
}

export interface CashPosition {
  accounts: CashAccount[];
  /** Open accounts left out of the total, by name. */
  leftOut: string[];
  /** Null while an account that counts has no balance: the cash, and so what is free, is not known. */
  cashCents: Cents | null;
  billsCents: Cents;
  goalsCents: Cents;
  horizonCents: Cents;
  cardsCents: Cents;
  pendingCents: Cents;
  /** Card payments the person started that have not left an account yet. */
  startedOutCents: Cents;
  committedCents: Cents;
  envelopesCents: Cents;
  freeCents: Cents | null;
  overAssignedCents: Cents;
}

/** Where the cash in the accounts that count goes: what is committed, what sits in envelopes and what is free. The parts add back to the cash exactly. */
export function getCashPosition(input: CashPositionInput): CashPosition {
  const counts = (account: OpenAccount) =>
    account.countedTowardTotal && account.archivedAt === null;
  const counted = input.accounts.filter(counts);
  const countedIds = new Set(counted.map((account) => account.id));
  const accounts = counted.map((account): CashAccount => {
    const bank =
      account.linkId !== null ? (input.bankBalances[account.id] ?? null) : null;
    return {
      id: account.id,
      name: account.name,
      cents: bank ?? account.balanceCents,
      isBank: bank !== null,
      balanceOn: account.balanceOn,
    };
  });
  const cashCents = accounts.some((a) => a.cents === null)
    ? null
    : accounts.reduce((sum, a) => sum + (a.cents ?? 0), 0);

  const holderById = getHolderById(input.accounts);
  const isHeldOutside = (id: string) => {
    const holder = holderById[id];
    return holder !== undefined && !countedIds.has(holder);
  };
  const goalsCents = input.goalIds
    .filter((id) => !isHeldOutside(id))
    .reduce((sum, id) => sum + (input.balances.assignedByItem[id] ?? 0), 0);
  const envelopesOutsideCents = input.envelopeIds
    .filter(isHeldOutside)
    .reduce(
      (sum, id) => sum + Math.max(0, input.balances.assignedByItem[id] ?? 0),
      0,
    );
  const envelopesCents =
    input.balances.assignedToEnvelopesCents - envelopesOutsideCents;
  const twinned = input.twinnedEmailIds ?? new Set<string>();
  const isPendingAtBank = (purchase: CashPositionInput['purchases'][number]) =>
    purchase.source === 'link'
      ? purchase.status === 'pending'
      : purchase.source === 'email' &&
        purchase.emailWaiting === true &&
        !twinned.has(purchase.id ?? '');
  const pendingCents = input.purchases
    .filter(
      (purchase) =>
        isPendingAtBank(purchase) &&
        purchase.amountCents > 0 &&
        purchase.accountId !== null &&
        countedIds.has(purchase.accountId),
    )
    .reduce((sum, purchase) => sum + purchase.amountCents, 0);

  const startedOutCents = (input.startedOut ?? [])
    .filter((entry) => countedIds.has(entry.accountId))
    .reduce((sum, entry) => sum + entry.cents, 0);
  const { balances } = input;
  const committedCents =
    balances.assignedToBillsCents +
    goalsCents +
    balances.assignedToHorizonCents +
    balances.assignedToCardsCents +
    pendingCents +
    startedOutCents;
  const free =
    cashCents === null ? null : cashCents - committedCents - envelopesCents;
  return {
    accounts,
    leftOut: input.accounts
      .filter((account) => account.archivedAt === null && !counts(account))
      .map((account) => account.name),
    cashCents,
    billsCents: balances.assignedToBillsCents,
    goalsCents,
    horizonCents: balances.assignedToHorizonCents,
    cardsCents: balances.assignedToCardsCents,
    pendingCents,
    startedOutCents,
    committedCents,
    envelopesCents,
    freeCents: free === null ? null : Math.max(0, free),
    overAssignedCents: free === null ? 0 : Math.max(0, -free),
  };
}
