import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { isNotShared } from '@apps/runway/utils/bankSharing';

/** The cards and accounts the bank has stopped sharing, by `getSideKey`. */
export const selectNotSharedSides = createSelector(
  [
    (state: RootState) => state.runway.bankSharing,
    (state: RootState) => state.runway.links,
    (state: RootState) => state.runway.cards,
    (state: RootState) => state.runway.accounts,
  ],
  (sharing, links, cards, accounts): ReadonlySet<string> => {
    const statusOf = new Map(links.map((link) => [link.id, link]));
    const stopped = (
      kind: 'card' | 'account',
      target: { id: string; linkId: string | null },
    ): string[] =>
      isNotShared(
        sharing[target.id],
        target.linkId,
        statusOf.get(target.linkId ?? ''),
      )
        ? [`${kind}:${target.id}`]
        : [];
    return new Set([
      ...cards.flatMap((card) => stopped('card', card)),
      ...accounts.flatMap((account) => stopped('account', account)),
    ]);
  },
);
