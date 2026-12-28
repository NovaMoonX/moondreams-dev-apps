import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { getStorage } from 'firebase-admin/storage';

import type { ReportStore } from './problemReports.js';

if (getApps().length === 0) {
  initializeApp();
}

/** The most one query gives; the daily run asks again until none are left. */
const MOST_AT_ONCE = 200;

const keysOf = (value: unknown) =>
  typeof value === 'object' && value !== null ? Object.keys(value) : [];

/** Problem reports on the real database and Storage. */
export function reportStore(): ReportStore {
  const root = getDatabase().ref();
  const reports = root.child('waybi/problemReports');
  return {
    read: async (path) => (await root.child(path).get()).val(),
    update: async (values) => {
      await root.update(values);
    },
    transaction: async (path, change) =>
      (await root.child(path).transaction(change, undefined, false)).committed,
    savePicture: async (path, base64) => {
      await getStorage()
        .bucket()
        .file(path)
        .save(Buffer.from(base64, 'base64'), {
          contentType: 'image/jpeg',
          resumable: false,
          metadata: { cacheControl: 'private, no-store' },
        });
    },
    deletePicture: async (path) => {
      await getStorage().bucket().file(path).delete({ ignoreNotFound: true });
    },
    readPicture: async (path) => {
      const file = getStorage().bucket().file(path);
      const [exists] = await file.exists();
      return exists ? (await file.download())[0].toString('base64') : null;
    },
    reportsWhere: async (field, upTo) =>
      keysOf(
        (
          await reports
            .orderByChild(field)
            .startAt(1)
            .endAt(upTo)
            .limitToFirst(MOST_AT_ONCE)
            .get()
        ).val(),
      ),
    reportsOf: async (uid) =>
      keysOf((await reports.orderByChild('uid').equalTo(uid).get()).val()),
    reportsAbout: async (uid) =>
      keysOf(
        (await reports.orderByChild('about/uid').equalTo(uid).get()).val(),
      ),
    hasSignIn: (uid) =>
      getAuth()
        .getUser(uid)
        .then(
          () => true,
          (error: unknown) => {
            if ((error as { code?: unknown }).code === 'auth/user-not-found')
              return false;
            throw error;
          },
        ),
  };
}
