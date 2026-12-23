import { Wallet } from 'lucide-react';

import { useAuth } from '@/hooks/useAuth';
import { store, useAppSelector } from '@/store';
import { formatCents } from '@/utils/moneyUtils';
import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import {
  getFreeDrawnCents,
  getPaymentStanding,
} from '@apps/runway/utils/billFill';
import ItemBadge from '@apps/runway/components/ItemBadge';
import type { SetAmountsPlace } from '@apps/runway/components/SetAmountsView';
import {
  COVER_FROM_WORDS,
  MOVE_WORDS,
  SET_AMOUNTS_WORDS,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getHolderMoveRoute } from '@apps/runway/engine/holderMoves';
import { useLiveEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  moveSeveral,
  newTransferMoveId,
  undoSeveral,
  type MoveLeftoverInput,
} from '@apps/runway/store/actions/transferActions';
import type { TransactionStep } from '@apps/runway/store/actions/heldTransaction';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectBills,
  selectEnvelopes,
  selectGoals,
  selectMainAccountId,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { Cents } from '@apps/runway/types';
import { splitMoves, type Take } from '@apps/runway/utils/setAmounts';

export const FREE_PLACE_ID = 'free';

export interface CoverTarget {
  id: string;
  name: string;
  cents: Cents;
}

/** The Free to Spend already counted toward bills beyond what is held, and which bills; null when there is none. */
export function useFreeDrawn(today: number) {
  const facts = useBillFillFacts(today, null);
  const bills = useAppSelector((state) => selectBills(state, today));
  const cents = getFreeDrawnCents(facts);
  if (cents <= 0) return null;
  const names = bills
    .filter(({ item }) =>
      (facts.payments[item.id] ?? []).some((payment) => {
        const entry = facts.billCover?.payments.find(
          ({ billId, dueOn }) => billId === item.id && dueOn === payment.dueOn,
        );
        const { cover } = getPaymentStanding(item.id, payment, facts);
        return (cover?.coveredCents ?? 0) > (entry?.coveredCents ?? 0);
      }),
    )
    .map(({ version }) => version.payload.name);
  return names.length === 0 ? null : { cents, names };
}

/** What money can come from: Free to Spend and every envelope or goal holding some, apart from the ones being covered. */
export function useCoverPlaces(
  today: number,
  excludeIds: readonly string[],
  /** What Free to Spend can give when that differs from what it holds now. */
  freeCents?: Cents,
): SetAmountsPlace[] {
  const balances = useAppSelector(selectBalances);
  const facts = useBillFillFacts(today, null);
  const drawnCents = getFreeDrawnCents(facts);
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const emojiOf = useLiveEmojiResolver();
  const toPlace = (id: string, name: string, emoji: string | null) => ({
    id,
    name,
    mark: <ItemBadge name={name} emoji={emoji} />,
    hasCents: Math.max(0, balances.assignedByItem[id] ?? 0),
    floor: 0,
    suggestedCents: 0,
  });
  const free = {
    id: FREE_PLACE_ID,
    name: SET_AMOUNTS_WORDS.freeName,
    mark: (
      <span className='bg-accent border-border grid size-10 shrink-0 place-items-center rounded-xl border'>
        <Wallet className='size-5' aria-hidden='true' />
      </span>
    ),
    hasCents: balances.hasMoney
      ? Math.max(0, (freeCents ?? balances.freeToSpendCents) - drawnCents)
      : 0,
    floor: 0,
    suggestedCents: 0,
  };
  if (!facts.isReady) return [];
  return [
    free,
    ...envelopes.map(({ item, version }) => ({
      ...toPlace(
        item.id,
        version.payload.name,
        emojiOf(version.payload.emoji, version.payload.groupId),
      ),
      isEssential: version.payload.priority === 'must',
    })),
    ...goals
      .filter(({ version }) => version.payload.state !== 'paused')
      .map(({ item, version }) =>
        toPlace(item.id, version.payload.name, version.payload.emoji),
      ),
  ].filter((place) => place.hasCents > 0 && !excludeIds.includes(place.id));
}

/** Moves what each place gives into what needs it, with one more step when given, all at once, and hands back the way to take it all back. */
export function useCoverMoves() {
  const { user } = useAuth();
  const level = useAppSelector(selectLevel);
  const accounts = useAppSelector(selectAccounts);
  const mainAccountId = useAppSelector(selectMainAccountId);
  return async (
    takes: readonly Take[],
    targets: readonly CoverTarget[],
    names: Record<string, string>,
    step?: TransactionStep,
  ) => {
    if (!user) throw new Error('Sign in again to move money.');
    const balances = selectBalances(store.getState());
    const getLeft = (id: string) =>
      Math.max(
        0,
        id === FREE_PLACE_ID
          ? balances.freeToSpendCents
          : (balances.assignedByItem[id] ?? 0),
      );
    if (takes.some((take) => take.cents > getLeft(take.id))) {
      throw new Error(COVER_FROM_WORDS.gone);
    }
    const inputs: MoveLeftoverInput[] = splitMoves(takes, targets).map(
      ({ fromId: sourceId, toId, cents }) => {
        const fromId = sourceId === FREE_PLACE_ID ? null : sourceId;
        const money = formatCents(cents);
        const fromName = names[sourceId];
        const toName = targets.find((target) => target.id === toId)?.name ?? '';
        return {
          moveId: newTransferMoveId(),
          fromId,
          toId,
          cents,
          isOutside: false,
          route: getHolderMoveRoute({
            level,
            fromId,
            toId,
            isOutside: false,
            accounts,
            mainAccountId,
          }),
          leftCents: fromId === null ? 0 : getLeft(sourceId),
          note: null,
          summary: MOVE_WORDS.summary(money, fromName, toName),
          undoText: MOVE_WORDS.undone(money, fromName, toName),
        };
      },
    );
    const encryption = await getRunwayEncryption(user.uid);
    const date =
      inputs.length > 0 || step
        ? await moveSeveral(user.uid, encryption, inputs, step)
        : todayAsUtcDate();
    return (undoStep?: TransactionStep) =>
      undoSeveral(
        user.uid,
        encryption,
        inputs.map(({ moveId, fromId, toId, cents, route, undoText }) => ({
          moveId,
          bill: null,
          cost: null,
          date,
          fromId,
          toId,
          cents,
          note: null,
          isOutside: false,
          route,
          undoText,
        })),
        undoStep,
      );
  };
}
