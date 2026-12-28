import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

import { FIREBASE_PROJECT, readApp, storeLinks } from './app.ts';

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

const firebase = initializeApp(
  process.env.FIRESTORE_EMULATOR_HOST
    ? { projectId: FIREBASE_PROJECT }
    : { credential: applicationDefault(), projectId: FIREBASE_PROJECT },
);
// Every publish also writes both store links, so the update screen's button opens the right page on every install,
// even one prompted before the links existed (owner, Dec 25: "Keep these screens actionable"). The links don't depend
// on the version, so writing iOS's link while prompting only Android changes nothing for iPhones. Until the app is in
// the App Store, an iPhone's link opens TestFlight.
// PLAY_CHECK=1 (a release on a Play track with a review, #1935) writes androidPlayVersion instead: phones below it are
// asked to update only once Google Play tells them it has the update, and builds from before that check ignore it.
const playCheck = process.env.PLAY_CHECK === '1';
if (playCheck && platforms.some((platform) => platform !== 'android'))
  throw new Error('PLAY_CHECK is for Android only: set PLATFORMS=android.');
const update = {
  ...Object.fromEntries(
    platforms.map((platform) => [playCheck ? 'androidPlayVersion' : `${platform}Version`, version]),
  ),
  // When each platform was asked for this version: the server waits a day after a version before relying on what
  // only that version's phones can do (functions/src/apps/waybi/quietPhones.ts quietReady). Written for a Play-checked
  // release too, beside androidPlayVersion.
  ...Object.fromEntries(platforms.map((platform) => [`${platform}VersionAt`, Date.now()])),
  ...storeLinks(app),
};
await getFirestore(firebase)
  .collection('appConfig')
  .doc(app.id)
  .set(update, { merge: true });
console.log(
  `Published appConfig/${app.id} ${JSON.stringify(update)}${process.env.FIRESTORE_EMULATOR_HOST ? ' (emulator)' : ''}`,
);
process.exit(0);
