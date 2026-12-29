import { onSchedule } from 'firebase-functions/v2/scheduler';

import { deleteDueAccounts } from './accountDeletion.js';
import { adminAccount, adminStore, deletionLog } from './deletionAdmin.js';
import { markJobDone } from './jobRunsDone.js';

/** Every hour: deletes each Waybi account whose 14 days are up. */
export const deleteDueWaybiAccounts = onSchedule(
  {
    schedule: 'every 60 minutes',
    timeZone: 'UTC',
    region: 'us-central1',
    timeoutSeconds: 540,
  },
  async () => {
    const counts = await deleteDueAccounts(
      adminStore(),
      adminAccount,
      Date.now(),
      deletionLog,
    );
    // A failed account is tried again next hour; only a sweep with none failed counts as finished well.
    if (counts.failed === 0) await markJobDone('deleteDueWaybiAccounts');
  },
);
