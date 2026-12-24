import type { RootState } from '@/store';
import type { BuildRecordsInput } from '@apps/runway/engine/confirm';
import { getCoveredCents } from '@apps/runway/engine/billCover';
import {
  selectBalances,
  selectBillCover,
} from '@apps/runway/store/selectors/billCoverSelectors';
import type { Cents } from '@apps/runway/types';
import {
  getNewlyHeld,
  stateWithConfirmed,
  type SavedDay,
} from '@apps/runway/utils/savedPreview';
import type { Amounts } from '@apps/runway/utils/setAmounts';

export interface LightPayPreviewInput
  extends Omit<BuildRecordsInput, 'edits'>, SavedDay {
  /** The place in `amounts` that is Free to Spend. */
  freeId: string;
  /** What each place gives, by line id or `freeId`. */
  amounts: Amounts;
}

export interface LightPayPreview {
  /** The same total as asked, with what Free to Spend would pay back into a bill taken from Free to Spend instead. */
  amounts: Amounts;
  /** Bill lines Free to Spend gives for, with how much moved to it. */
  moved: { lineId: string; cents: Cents }[];
  /** What Free to Spend also starts holding for a bill that was already short of this pay. */
  also: { name: string; cents: Cents }[];
  /** Free to Spend once the pay is saved. */
  freeAfterCents: Cents;
}

/**
 * What confirming a light pay would save. A bill that is due soon is held for by Free to Spend as soon
 * as the pay stops carrying it, so what that would pay back is moved onto Free to Spend up front.
 */
export function previewLightPay(
  state: RootState,
  input: LightPayPreviewInput,
): LightPayPreview {
  const toSaved = (amounts: Amounts) =>
    stateWithConfirmed(state, {
      ...input,
      edits: Object.fromEntries(
        input.draft.lines.flatMap((line) =>
          (amounts[line.lineId] ?? 0) > 0
            ? [[line.lineId, line.cents - amounts[line.lineId]] as const]
            : [],
        ),
      ),
    });
  const cover = selectBillCover(state);
  const after = selectBillCover(toSaved(input.amounts));
  const asked = input.amounts[input.freeId] ?? 0;
  const room = Math.max(0, selectBalances(state).freeToSpendCents - asked);
  const shifted = input.draft.lines.reduce<{
    amounts: Record<string, Cents>;
    moved: LightPayPreview['moved'];
    room: Cents;
  }>(
    (acc, line) => {
      const take = acc.amounts[line.lineId] ?? 0;
      const { bill } = line;
      if (take <= 0 || bill === null) return acc;
      const covered =
        getCoveredCents(after, line.itemId, bill.dueOn) -
        getCoveredCents(cover, line.itemId, bill.dueOn);
      const cents = Math.min(take, Math.max(0, covered), acc.room);
      if (cents === 0) return acc;
      return {
        amounts: {
          ...acc.amounts,
          [line.lineId]: take - cents,
          [input.freeId]: (acc.amounts[input.freeId] ?? 0) + cents,
        },
        moved: [...acc.moved, { lineId: line.lineId, cents }],
        room: acc.room - cents,
      };
    },
    { amounts: { ...input.amounts }, moved: [], room },
  );
  const saved = toSaved(shifted.amounts);
  return {
    amounts: shifted.amounts,
    moved: shifted.moved,
    also: getNewlyHeld(state, saved),
    freeAfterCents: selectBalances(saved).freeToSpendCents,
  };
}
