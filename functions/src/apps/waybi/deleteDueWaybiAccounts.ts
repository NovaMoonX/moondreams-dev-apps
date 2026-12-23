import { onSchedule } from 'firebase-functions/v2/scheduler';

import { deleteDueAccounts } from './accountDeletion.js';
import { adminAccount, adminStore, deletionLog } from './deletionAdmin.js';

/** Every hour: deletes each Waybi account whose 14 days are up. */
export const deleteDueWaybiAccounts = onSchedule(
  {
    schedule: 'every 60 minutes',
    timeZone: 'UTC',
    region: 'us-central1',
    timeoutSeconds: 540,
  },
  async () => {
    await deleteDueAccounts(
      adminStore(),
      adminAccount,
      Date.now(),
      deletionLog,
    );
  },
);
