import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { isSavingFor } from '@apps/runway/engine/pace';
import { describeBillRepeat } from '@apps/runway/engine/billRepeat';
import { HOLDS_PROMPT_WORDS } from '@apps/runway/constants';
import type { BillFundedBy } from '@apps/runway/types';
import { getAccountMoveName } from '@apps/runway/utils/accountText';
import { isSavingUpBill } from '@apps/runway/utils/billText';
import { describeCadenceLine } from '@apps/runway/utils/fundingText';
import {
  selectAccounts,
  selectBills,
  selectEnvelopes,
  selectGoals,
  selectIsAccountsLoaded,
  selectChargedToAskedIds,
  selectKeptInAskedIds,
  selectMainAccountId,
  selectUnheldIds,
} from '@apps/runway/store/selectors/runwaySelectors';

export type HeldKind = 'bill' | 'goal' | 'envelope';

export interface UnheldItem {
  id: string;
  kind: HeldKind;
  name: string;
  emoji: string | null;
  groupId: string | null;
  /** How its money builds up, in a few words ("Yearly · saved up over several pays"). */
  howItBuilds: string;
  /** Money that sits for several pays before it is used comes first in its section. */
  isSavedUp: boolean;
}

/** The section order: what waits longest first. */
export const HELD_KINDS: readonly HeldKind[] = ['bill', 'goal', 'envelope'];

const describeBillBuild = (fundedBy: BillFundedBy, isSavedUp: boolean) => {
  if (isSavedUp) return HOLDS_PROMPT_WORDS.builds.savedUp;
  if (fundedBy.kind === 'lastBefore')
    return HOLDS_PROMPT_WORDS.builds.payBefore;
  if (fundedBy.kind === 'suggested') return HOLDS_PROMPT_WORDS.builds.spread;
  return HOLDS_PROMPT_WORDS.builds.pickedPay;
};

const byLongestWait = (a: UnheldItem, b: UnheldItem) =>
  Number(b.isSavedUp) - Number(a.isSavedUp) || a.name.localeCompare(b.name);

/** Whether an item is marked on its row and sheet as still needing the account its money waits in. */
export const useIsKeptInAsked = (itemId: string) =>
  useAppSelector((state) =>
    selectKeptInAskedIds(state, todayAsUtcDate()).has(itemId),
  );

/** Whether a bill is marked on its sheet as still needing the card or account it is charged to (Link only). */
export const useIsChargedToAsked = (billId: string) =>
  useAppSelector((state) =>
    selectChargedToAskedIds(state, todayAsUtcDate()).has(billId),
  );

/** Whether an item's row carries the dot for an account still to choose: where its money is kept, or for a bill what it is charged to. */
export const useNeedsAccountChoice = (itemId: string) => {
  const isKeptInAsked = useIsKeptInAsked(itemId);
  const isChargedToAsked = useIsChargedToAsked(itemId);
  return isKeptInAsked || isChargedToAsked;
};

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

  const unheldIds = useAppSelector((state) => selectUnheldIds(state, today));
  const isUnheld = ({ item }: { item: { id: string } }) =>
    unheldIds.has(item.id);
  const billRows = bills
    .filter(isUnheld)
    .map(({ item, version: { payload } }) => {
      const schedule = payload.timing.schedule;
      const isSavedUp = isSavingUpBill(schedule, payload.fundedBy);
      return {
        id: item.id,
        kind: 'bill' as const,
        name: payload.name,
        emoji: payload.emoji,
        groupId: payload.groupId,
        howItBuilds: `${describeBillRepeat(schedule)} · ${describeBillBuild(payload.fundedBy, isSavedUp)}`,
        isSavedUp,
      };
    });
  const goalRows = goals
    .filter(isUnheld)
    .map(({ item, version: { payload } }) => ({
      id: item.id,
      kind: 'goal' as const,
      name: payload.name,
      emoji: payload.emoji,
      groupId: payload.groupId,
      howItBuilds: isSavingFor(payload)
        ? HOLDS_PROMPT_WORDS.builds.goal
        : HOLDS_PROMPT_WORDS.builds.goalIdle,
      isSavedUp: isSavingFor(payload),
    }));
  const envelopeRows = envelopes
    .filter(isUnheld)
    .map(({ item, version: { payload } }) => ({
      id: item.id,
      kind: 'envelope' as const,
      name: payload.name,
      emoji: payload.emoji,
      groupId: payload.groupId,
      howItBuilds:
        payload.funding.cadence.kind === 'none'
          ? HOLDS_PROMPT_WORDS.builds.envelopeIdle
          : describeCadenceLine(payload.funding.cadence),
      isSavedUp: false,
    }));
  const unheld: UnheldItem[] = [
    ...billRows.sort(byLongestWait),
    ...goalRows.sort(byLongestWait),
    ...envelopeRows.sort(byLongestWait),
  ];
  const pickable = [
    ...accounts.filter((account) => account.linkId !== null),
    ...accounts.filter((account) => account.linkId === null),
  ];
  const isWorthAsking = isLoaded && unheld.length > 0 && accounts.length >= 2;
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
    mainId:
      main && pickable.some((entry) => entry.id === main.id) ? main.id : null,
    accounts: pickable,
    isWorthAsking,
    isOnHome: isWorthAsking && !isHidden,
    isAfterLink: isWorthAsking && choice?.isOff !== true,
  };
}
