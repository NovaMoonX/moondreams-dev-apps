import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  getDatabase,
  type Query,
  type Reference,
} from 'firebase-admin/database';
import { getStorage } from 'firebase-admin/storage';

import { REPORT_NODES, type ReportStore } from './problemReports.js';

if (getApps().length === 0) {
  initializeApp();
}

/** The most one query gives; the daily run asks again until none are left. */
const MOST_AT_ONCE = 200;

const keysOf = (value: unknown) =>
  typeof value === 'object' && value !== null ? Object.keys(value) : [];

/** Reports of both kinds on the real database and Storage. */
export function reportStore(): ReportStore {
  const root = getDatabase().ref();
  const both = REPORT_NODES.map((node) => root.child(`waybi/${node}`));
  const about = root.child('waybi/personReports').orderByChild('about/uid');
  /** The numbers a query gives in either place. */
  const numbers = async (query: (reports: Reference) => Query) =>
    (
      await Promise.all(
        both.map(async (reports) => keysOf((await query(reports).get()).val())),
      )
    ).flat();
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
    reportsWhere: (field, upTo) =>
      numbers((reports) =>
        reports
          .orderByChild(field)
          .startAt(1)
          .endAt(upTo)
          .limitToFirst(MOST_AT_ONCE),
      ),
    reportsOf: (uid) =>
      numbers((reports) => reports.orderByChild('uid').equalTo(uid)),
    reportsAbout: async (uid) => keysOf((await about.equalTo(uid).get()).val()),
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
