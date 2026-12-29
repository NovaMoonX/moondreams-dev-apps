import type { Reference } from 'firebase-admin/database';

import { isStaleCheckIn, type CheckInCleanupStore } from './checkIn.js';
import { shallowKeys } from './prunePoints.js';

// The store for the daily check-in clean-up (`pruneCheckIns`, checkIn.ts), run by pruneWaybiVisits once a day. A
// person's records are one per asker, a few hundred at most, so each person's are read whole.
export const checkInCleanupStore = (root: Reference): CheckInCleanupStore => ({
  owners: () => shallowKeys(root, 'waybi/checkIns'),
  recordsOf: async (owner) =>
    ((await root.child(`waybi/checkIns/${owner}`).get()).val() as Record<
      string,
      unknown
    > | null) ?? {},
  removeIfStale: async (owner, asker, nowMs) => {
    // Checked again on the server's own value: a first pass on a cached copy asks to remove only what it saw, and a
    // new ask on the server makes that pass run again and keep the record. Returning undefined leaves it as it is.
    const r = await root
      .child(`waybi/checkIns/${owner}/${asker}`)
      .transaction(
        (now: unknown) =>
          now === null || isStaleCheckIn(now, nowMs) ? null : undefined,
        undefined,
        false,
      );
    return r.committed && !r.snapshot.exists();
  },
});
