import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getHolderById } from '@apps/runway/engine/accounts';
import { getAccountMoveName } from '@apps/runway/utils/accountText';
import {
  selectAccounts,
  selectBills,
  selectEnvelopes,
  selectGoals,
  selectIsAccountsLoaded,
  selectMainAccountId,
} from '@apps/runway/store/selectors/runwaySelectors';

export interface UnheldItem {
  id: string;
  name: string;
  emoji: string | null;
}

/** The open goals, envelopes and bills no open account holds, the accounts to pick from (linked first), and whether the "where are they kept" question is worth asking now: only with two or more accounts, since one account holds everything anyway. */
export function useHoldsPrompt() {
  const now = useNow(60_000);
  const today = todayAsUtcDate(now);
  const isLoaded = useAppSelector(selectIsAccountsLoaded);
  const accounts = useAppSelector(selectAccounts);
  const goals = useAppSelector((state) => selectGoals(state, today));
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const bills = useAppSelector((state) => selectBills(state, today));
  const mainAccountId = useAppSelector(selectMainAccountId);
  const choice = useAppSelector((state) => state.runway.plan?.holdsPrompt);

  const holderById = getHolderById(accounts);
  const unheld: UnheldItem[] = [...goals, ...envelopes, ...bills]
    .filter(({ item }) => holderById[item.id] === undefined)
    .map(({ item, version }) => ({
      id: item.id,
      name: version.payload.name,
      emoji: version.payload.emoji,
    }));
  const pickable = [
    ...accounts.filter((account) => account.linkId !== null),
    ...accounts.filter((account) => account.linkId === null),
  ];
  const isWorthAsking =
    isLoaded &&
    unheld.length > 0 &&
    accounts.length >= 2;
  const seenIds = choice?.seenIds ?? null;
  const hasNewItem =
    seenIds !== null && unheld.some((item) => !seenIds.includes(item.id));
  const isHidden =
    choice?.isOff === true ||
    (choice?.askAfter != null && now < choice.askAfter && !hasNewItem);

  const main = accounts.find((account) => account.id === mainAccountId);
  return {
    unheld,
    mainName: main ? getAccountMoveName(main, accounts) : null,
    accounts: pickable,
    isWorthAsking,
    isOnHome: isWorthAsking && !isHidden,
    isAfterLink: isWorthAsking && choice?.isOff !== true,
  };
}
