import { queryOptions } from '@tanstack/react-query';
import {
  collection,
  getDocsFromServer,
  query,
  where,
} from 'firebase/firestore';

import { db } from '@lib/firebase/config';
import { createSealedReader } from '@lib/security';
import { DAY_MS } from '@apps/runway/engine/dates';
import { openRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { openJson } from '@apps/runway/security';
import { openPurchase } from '@apps/runway/store/listeners/openLedger';
import type { DateOnly, PurchaseDoc } from '@apps/runway/types';
import { listPicks } from '@apps/runway/utils/envelopeUse';

/** How far before the recent window picks are read: two half-lives, past which one hardly moves the order. */
const PAST_PICK_DAYS = 60;

/** The picks dated in the weeks before the recent window, which can be as short as two weeks. Held for the visit and never persisted. */
export function pastPicksQueryOptions(uid: string, recentFrom: DateOnly) {
  return queryOptions({
    queryKey: ['runway', 'pastPicks', uid, recentFrom] as const,
    queryFn: async () => {
      const read = createSealedReader(
        await openRunwayEncryption(uid),
        openJson,
      );
      const snapshot = await getDocsFromServer(
        query(
          collection(db, 'apps', 'runway', 'plans', uid, 'purchases'),
          where('date', '>=', recentFrom - PAST_PICK_DAYS * DAY_MS),
          where('date', '<', recentFrom),
        ),
      );
      const purchases = await Promise.all(
        snapshot.docs.map((entry) =>
          openPurchase(
            { ...(entry.data() as PurchaseDoc), id: entry.id },
            read,
          ),
        ),
      );
      const result = listPicks(purchases);
      return result;
    },
    staleTime: Infinity,
    retry: 1,
  });
}
