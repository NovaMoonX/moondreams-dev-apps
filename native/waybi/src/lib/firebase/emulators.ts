import { getApp } from '@react-native-firebase/app';
import { connectAuthEmulator, getAuth } from '@react-native-firebase/auth';
import {
  connectDatabaseEmulator,
  getDatabase,
} from '@react-native-firebase/database';
import {
  connectFirestoreEmulator,
  getFirestore,
} from '@react-native-firebase/firestore';
import { Platform } from 'react-native';

import { applyDatabaseEmulatorOnce } from '../../../modules/waybi-tracking';

/** The repo root's firebase.json emulator ports, so the app and the site share one local suite. */
export const EMULATOR_PORTS = {
  auth: 9099,
  database: 9000,
  firestore: 8080,
  functions: 5001,
} as const;

/**
 * Dev only: talk to the local emulators (`npm run emulators` at the repo root) instead of the moondreams-dev-apps
 * project, when Metro starts with EXPO_PUBLIC_USE_FIREBASE_EMULATORS=true (`npm run start:emulators`). Never in a
 * release build, where `__DEV__` is false. The Android emulator reaches the computer at 10.0.2.2 and the iOS
 * simulator at 127.0.0.1; EXPO_PUBLIC_FIREBASE_EMULATOR_HOST overrides both (a phone on the same Wi-Fi).
 */
export const USE_FIREBASE_EMULATORS =
  __DEV__ && process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS === 'true';

export const FIREBASE_EMULATOR_HOST =
  process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST ??
  (Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1');

if (USE_FIREBASE_EMULATORS) {
  getApp();
  connectAuthEmulator(
    getAuth(),
    `http://${FIREBASE_EMULATOR_HOST}:${EMULATOR_PORTS.auth}`,
  );
  // On Android the tracking module applies it natively, once per process: React Native Firebase's own
  // connectDatabaseEmulator applies it again on every later read, and after a JavaScript reload that throws on a
  // native thread ("Cannot call useEmulator() after instance has already been initialized"), crashing the
  // development build (CI's phone, Dec 23). `npm run database-emulator:check` keeps it that way.
  if (
    !applyDatabaseEmulatorOnce(FIREBASE_EMULATOR_HOST, EMULATOR_PORTS.database)
  ) {
    try {
      connectDatabaseEmulator(
        getDatabase(),
        FIREBASE_EMULATOR_HOST,
        EMULATOR_PORTS.database,
      );
    } catch {
      // A background upload already pointed the database at the same emulator in this process.
    }
  }
  connectFirestoreEmulator(
    getFirestore(),
    FIREBASE_EMULATOR_HOST,
    EMULATOR_PORTS.firestore,
  );
  console.log(
    `[firebase] Using local emulators at ${FIREBASE_EMULATOR_HOST}`,
    EMULATOR_PORTS,
  );
}
