import { getApp } from '@react-native-firebase/app';
import { initializeAppCheck } from '@react-native-firebase/app-check';

import { USE_FIREBASE_EMULATORS } from './emulators';

/**
 * Every request carries an App Check token: Play Integrity on Android, App Attest (Device Check on older iPhones) on
 * iOS. Development builds and the emulators use the debug provider; register a dev build's debug token (printed in
 * its log) in the Firebase console before enforcement is turned on. The site uses reCAPTCHA Enterprise instead.
 */
export function startAppCheck(): void {
  const debug = __DEV__ || USE_FIREBASE_EMULATORS;
  initializeAppCheck(getApp(), {
    provider: {
      providerOptions: {
        android: { provider: debug ? 'debug' : 'playIntegrity' },
        apple: { provider: debug ? 'debug' : 'appAttestWithDeviceCheckFallback' },
      },
    },
    isTokenAutoRefreshEnabled: true,
  });
}
