import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

import { FIREBASE_PROJECT, readApp } from './app.ts';

// The version gate: installs older than APP_VERSION on the named PLATFORMS see the update screen. Written to
// `appConfig/<app>` (the app reads it before sign-in) with the deploy service account; FIRESTORE_EMULATOR_HOST tries it locally.
const app = readApp();
const version = process.env.APP_VERSION ?? '';
const platforms = (process.env.PLATFORMS ?? 'ios,android')
  .split(',')
  .map((platform) => platform.trim());

if (!/^\d+\.\d+\.\d+$/.test(version))
  throw new Error(
    `Set APP_VERSION to a version like 1.0.0 (got "${version}").`,
  );
if (
  platforms.some((platform) => platform !== 'ios' && platform !== 'android')
) {
  throw new Error(
    `PLATFORMS must be ios, android or both (got "${platforms.join(',')}").`,
  );
}

// A release that doesn't lock older versions out writes nothing: the workflow still tags this platform as handled, so
// the scheduled check in mobile-version-gate.yml never raises the lock later.
if (!app.lockOlderVersions) {
  console.log(
    `${app.id} ${version} doesn't lock older versions out (LOCK_OLDER_VERSIONS = false in native/${app.id}/src/constants/version.ts): appConfig/${app.id} left as it is.`,
  );
  process.exit(0);
}

const firebase = initializeApp(
  process.env.FIRESTORE_EMULATOR_HOST
    ? { projectId: FIREBASE_PROJECT }
    : { credential: applicationDefault(), projectId: FIREBASE_PROJECT },
);
const update = Object.fromEntries(
  platforms.map((platform) => [`${platform}Version`, version]),
);
await getFirestore(firebase)
  .collection('appConfig')
  .doc(app.id)
  .set(update, { merge: true });
console.log(
  `Published appConfig/${app.id} ${JSON.stringify(update)}${process.env.FIRESTORE_EMULATOR_HOST ? ' (emulator)' : ''}`,
);
process.exit(0);
