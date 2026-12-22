import { createSelector } from '@reduxjs/toolkit';
import { getHolderById } from '@apps/runway/engine/accounts';
import { selectBankBacking } from '@apps/runway/store/selectors/balanceSelectors';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectAccountHoldings,
  selectAccounts,
  selectBills,
  selectEnvelopes,
  selectGoals,
  selectMainAccountId,
  selectOpenHorizonItems,
} from '@apps/runway/store/selectors/runwaySelectors';
import { selectAccountSharesWaiting } from '@apps/runway/store/selectors/waitingMoveSelectors';

/** How far each account's balance falls short of what the plan counts in it, by account id (0 when it doesn't): at Link its share of Free to Spend with waiting moves netted in, below Link the balance less what it holds (and, for the main account, what nobody placed and Free to Spend). */
export const selectAccountGaps = createSelector(
  [
    selectBankBacking,
    selectAccountSharesWaiting,
    selectAccountHoldings,
    selectAccounts,
    selectMainAccountId,
    selectBalances,
    selectGoals,
    selectEnvelopes,
    selectBills,
    selectOpenHorizonItems,
  ],
  (
    backing,
    shares,
    holdings,
    accounts,
    mainAccountId,
    balances,
    goals,
    envelopes,
    bills,
    events,
  ): Record<string, number> => {
    const holderById = getHolderById(accounts);
    const countedCents = [...goals, ...envelopes, ...bills, ...events]
      .filter(({ item }) => holderById[item.id] === undefined)
      .reduce(
        (sum, { item }) => sum + (balances.assignedByItem[item.id] ?? 0),
        0,
      );
    const leftOf = (accountId: string): number | null => {
      const share = backing.isBacked
        ? shares.accounts.find((entry) => entry.accountId === accountId)
        : undefined;
      if (share !== undefined) return share.freeCents;
      const unassigned = holdings[accountId]?.unassignedCents ?? null;
      if (unassigned === null) return null;
      return accountId === mainAccountId
        ? unassigned - countedCents - balances.freeToSpendCents
        : unassigned;
    };
    return Object.fromEntries(
      accounts.map((account) => {
        const left = leftOf(account.id);
        return [account.id, left !== null && left < 0 ? -left : 0];
      }),
    );
  },
);
