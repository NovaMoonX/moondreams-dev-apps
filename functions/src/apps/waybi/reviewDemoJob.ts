import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { runReviewDemo } from './reviewDemo.js';

if (getApps().length === 0) {
  initializeApp();
}

/** Every 5 minutes: the store reviewers' made-up person gets a fresh made-up spot (#1937, reviewDemo.ts). */
export const moveWaybiReviewDemo = onSchedule(
  { schedule: 'every 5 minutes', timeZone: 'UTC', region: 'us-central1', timeoutSeconds: 60 },
  async () => {
    const db = getDatabase();
    const result = await runReviewDemo({
      now: Date.now(),
      uidForPhone: (phone) =>
        getAuth()
          .getUserByPhoneNumber(phone)
          .then((user) => user.uid)
          .catch((error: { code?: string }) => {
            if (error.code === 'auth/user-not-found') return null;
            throw error;
          }),
      store: {
        read: async (path) => (await db.ref(path).get()).val() as unknown,
        write: async (path, value) => {
          await db.ref(path).set(value);
        },
      },
    });
    logger.info('waybi.reviewDemo', result);
  },
);
