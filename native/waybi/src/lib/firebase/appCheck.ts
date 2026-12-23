import { getApp } from '@react-native-firebase/app';
import {
  type AppCheck,
  getToken,
  initializeAppCheck,
} from '@react-native-firebase/app-check';

import { configureTrackingUploads } from '../../../modules/waybi-tracking';

import {
  EMULATOR_PORTS,
  FIREBASE_EMULATOR_HOST,
  USE_FIREBASE_EMULATORS,
} from './emulators';

let appCheck: AppCheck | null = null;

/**
 * Every request carries an App Check token: Play Integrity on Android, App Attest (Device Check on older iPhones) on
 * iOS. Development builds and the emulators use the debug provider; register a dev build's debug token (printed in
 * its log) in the Firebase console before enforcement is turned on. The site uses reCAPTCHA Enterprise instead.
 */
export function startAppCheck(): void {
  const debug = __DEV__ || USE_FIREBASE_EMULATORS;
  appCheck = initializeAppCheck(getApp(), {
    provider: {
      providerOptions: {
        android: { provider: debug ? 'debug' : 'playIntegrity' },
        apple: {
          provider: debug ? 'debug' : 'appAttestWithDeviceCheckFallback',
        },
      },
    },
    isTokenAutoRefreshEnabled: true,
  });
  // Background uploads run without this JavaScript, so the native side is told the same setup.
  configureTrackingUploads({
    debugAppCheck: debug,
    ...(USE_FIREBASE_EMULATORS
      ? {
          emulatorHost: FIREBASE_EMULATOR_HOST,
          emulatorPort: EMULATOR_PORTS.database,
        }
      : {}),
  });
}

/** A current App Check token, for a request the Firebase SDKs don't make themselves (a callable). */
export async function appCheckToken(): Promise<string> {
  if (!appCheck) throw new Error('App Check has not started yet');
  return (await getToken(appCheck)).token;
}
