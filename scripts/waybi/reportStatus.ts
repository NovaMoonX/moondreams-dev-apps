import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';

import {
  changeReport,
  type ReportStore,
} from '../../functions/src/apps/waybi/problemReports.ts';
import { readStatusRequest } from './reportStatusRequest.ts';

// Moves Waybi problem reports to a new state: `npm run waybi:report-status`, run by waybi-report-status.yml. This repo
// is public and so are a run's inputs and its log, so it takes and prints numbers and a state, and never any words.

const PROJECT_ID = 'moondreams-dev-apps';

const request = readStatusRequest(process.env);

initializeApp({
  credential: applicationDefault(),
  databaseURL:
    process.env.FIREBASE_DATABASE_URL ??
    `https://${PROJECT_ID}-default-rtdb.firebaseio.com`,
});

const root = getDatabase().ref();
const notHere = async () => {
  throw new Error('Only the state of a report is changed here.');
};
const store: ReportStore = {
  read: async (path) => (await root.child(path).get()).val(),
  transaction: async (path, change) =>
    (await root.child(path).transaction(change, undefined, false)).committed,
  update: notHere,
  savePicture: notHere,
  deletePicture: notHere,
  readPicture: notHere,
  reportsWhere: notHere,
  reportsOf: notHere,
  reportsAbout: notHere,
  hasSignIn: notHere,
};

const results = await Promise.all(
  request.numbers.map(async (number) => {
    const isThere = await changeReport(
      store,
      number,
      { status: request.status, fixedIn: request.fixedIn },
      Date.now(),
    );
    console.log(`${number}: ${isThere ? request.status : 'no such problem report'}`);
    return isThere;
  }),
);
process.exit(results.every(Boolean) ? 0 : 1);
