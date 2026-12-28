import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';

import type {
  AccountPort,
  DeletionLog,
  DeletionStore,
} from './accountDeletion.js';
import { deleteReportsOf } from './problemReports.js';
import { reportStore } from './reportStore.js';

if (getApps().length === 0) {
  initializeApp();
}

export function adminStore(): DeletionStore {
  const root = getDatabase().ref();
  return {
    read: async (path) => (await root.child(path).get()).val(),
    write: async (path, value) => {
      await (value === null
        ? root.child(path).remove()
        : root.child(path).set(value));
    },
    transaction: async (path, update) =>
      (await root.child(path).transaction(update, undefined, false)).committed,
    dueUids: async (now, limit) =>
      Object.keys(
        (
          await root
            .child('waybi/deletions')
            .orderByChild('deleteAt')
            .endAt(now)
            .limitToFirst(limit)
            .get()
        ).val() ?? {},
      ),
  };
}

const isGone = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === 'auth/user-not-found';

export const adminAccount: AccountPort = {
  usesOtherApps: async (uid) =>
    (await getFirestore().doc(`users/${uid}`).get()).exists,
  deleteUser: (uid) =>
    getAuth()
      .deleteUser(uid)
      .catch((error: unknown) => {
        if (!isGone(error)) throw error;
      }),
  deleteDocument: async (path) => {
    // Firestore's delete is fine when the document is missing.
    await getFirestore().doc(path).delete();
  },
  deleteReports: async (uid) => {
    await deleteReportsOf(reportStore(), uid);
  },
  removePhone: async (uid) => {
    await getAuth()
      .updateUser(uid, { phoneNumber: null })
      .catch((error: unknown) => {
        if (!isGone(error)) throw error;
      });
  },
};

export const deletionLog: DeletionLog = {
  info: (event, fields) => logger.info(event, fields),
  warn: (event, fields) => logger.warn(event, fields),
  error: (event, fields) => logger.error(event, fields),
};
