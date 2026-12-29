import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';

import {
  JOB_RUNS_PATH,
  staleJobs,
} from '../../functions/src/apps/waybi/jobRuns.ts';

// Which of Waybi's scheduled jobs haven't finished well for over 26 hours: `npm run waybi:job-runs`, run by
// waybi-job-runs.yml. Prints one line of JSON, the jobs' names and last good finish only (this repo and its logs are
// public, and nothing here is about a person). Reads `waybi/jobRuns` and writes nothing.

const PROJECT_ID = 'moondreams-dev-apps';

initializeApp({
  credential: applicationDefault(),
  databaseURL:
    process.env.FIREBASE_DATABASE_URL ??
    `https://${PROJECT_ID}-default-rtdb.firebaseio.com`,
});

const runs = (await getDatabase().ref(JOB_RUNS_PATH).get()).val();
const verdict = staleJobs(runs, Date.now());
if (!verdict.watching)
  console.error(
    'No Waybi job has saved a finish time yet, so none is counted as stopped.',
  );
console.log(JSON.stringify(verdict.stale));
process.exit(0);
