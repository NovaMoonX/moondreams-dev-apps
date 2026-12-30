import { onSchedule } from 'firebase-functions/v2/scheduler';

import { deleteDueAccounts } from './accountDeletion.js';
import { adminAccount, adminStore, deletionLog } from './deletionAdmin.js';
import { markJobDone } from './jobRunsDone.js';
import { clearOldLooks } from './lookCountAdmin.js';

/**
 * Every hour: deletes the counts of who looked at someone on a day that is over, then each Waybi account whose 14 days
 * are up. One job for both, since a second one that wakes every hour costs a cold start each time
 * (docs/cost-efficiency.md).
 */
export const deleteDueWaybiAccounts = onSchedule(
  {
    schedule: 'every 60 minutes',
    timeZone: 'UTC',
    region: 'us-central1',
    timeoutSeconds: 540,
  },
  async () => {
    const looks = await clearOldLooks();
    const counts = await deleteDueAccounts(
      adminStore(),
      adminAccount,
      Date.now(),
      deletionLog,
    );
    // What failed is tried again next hour; only a run with nothing failed counts as finished well.
    if (counts.failed === 0 && looks.failed === 0)
      await markJobDone('deleteDueWaybiAccounts');
  },
);
