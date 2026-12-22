import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { HELD_WORDS } from '@apps/runway/constants';
import { resolveCurrentOrNext } from '@apps/runway/engine/resolve';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectAllPurposeEmojis } from '@apps/runway/store/selectors/runwaySelectors';
import { resolveItemEmoji } from '@apps/runway/utils/purposeEmoji';

export type HoldingKind = 'envelope' | 'bill' | 'goal';

interface StoppedRow {
  itemId: string;
  name: string;
  emoji: string | null;
  cents: number;
  fact: string;
}

/** The items of a kind that stopped (archived, or past their last day) and still keep their money, so their sheet can release it. */
export const selectStoppedHolding = createSelector(
  [
    (state: RootState) => state.runway.items,
    (state: RootState) => state.runway.versions,
    selectBalances,
    selectAllPurposeEmojis,
    (_state: RootState, on: number) => on,
    (_state: RootState, _on: number, kind: HoldingKind) => kind,
  ],
  (items, versions, balances, purposeEmojis, on, kind): StoppedRow[] => {
    const result = items
      .filter(
        (item) =>
          item.kind === kind &&
          item.heldReleasedOn === null &&
          ((item.archivedAt !== null && item.archivedAt <= on) ||
            (item.endedAt !== null && item.endedAt < on)) &&
          (balances.assignedByItem[item.id] ?? 0) > 0,
      )
      .flatMap((item) => {
        const version = resolveCurrentOrNext(versions, item.id, on);
        if (!version || version.kind !== kind) return [];
        const row: StoppedRow = {
          itemId: item.id,
          name: version.payload.name,
          emoji: resolveItemEmoji(
            version.payload.emoji,
            'groupId' in version.payload ? version.payload.groupId : null,
            purposeEmojis,
          ),
          cents: balances.assignedByItem[item.id] ?? 0,
          fact:
            item.archivedAt !== null
              ? HELD_WORDS.archived
              : HELD_WORDS.ended(formatDateOrdinalUTC(item.endedAt ?? on)),
        };
        return [row];
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    return result;
  },
);
