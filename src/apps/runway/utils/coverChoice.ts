import type { Cents } from '@apps/runway/types';
import {
  getRoom,
  getStatus,
  takeInOrder,
  type AmountPlace,
  type Amounts,
} from '@apps/runway/utils/setAmounts';

export interface CoverChoice {
  /** The places ticked, in the order they were ticked. */
  picked: string[];
  custom: Amounts | null;
  isOther: boolean;
}

export const NO_COVER_CHOICE: CoverChoice = {
  picked: [],
  custom: null,
  isOther: false,
};

export const getCoverAmounts = (
  places: readonly AmountPlace[],
  need: Cents,
  { picked, custom }: CoverChoice,
): Amounts =>
  custom ??
  takeInOrder(
    picked.flatMap((id) => places.find((place) => place.id === id) ?? []),
    need,
  );

export function getCoverState(
  places: readonly AmountPlace[],
  need: Cents,
  choice: CoverChoice,
) {
  const amounts = getCoverAmounts(places, need, choice);
  const status = getStatus(places, amounts, need);
  const hasNothing = places.every((place) => getRoom(place) === 0);
  return {
    amounts,
    ...status,
    hasNothing,
    isReady: need === 0 || choice.isOther || hasNothing || status.canUse,
  };
}

/** The one figure a light pay's lead and footer both say; the whole need once it has all been placed. */
export const getStillToPlace = (need: number, covered: number) =>
  covered >= need ? need : need - covered;

export const getTakes = (places: readonly AmountPlace[], amounts: Amounts) =>
  places.flatMap(({ id }) =>
    (amounts[id] ?? 0) > 0 ? [{ id, cents: amounts[id] }] : [],
  );
