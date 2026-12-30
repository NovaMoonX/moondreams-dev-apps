import { Platform } from 'react-native';

import { USE_FIREBASE_EMULATORS } from '@/lib/firebase/emulators';

import { LIVE_LEASE_MS, TEST_LIVE_LEASE_MS } from './liveState';

/**
 * How long one call keeps Live on: a day, except in an Android development build on the test database, where it's a
 * few minutes so the phone checks can watch the tracking service renew it with Waybi closed (LiveCheck.kt uses the
 * same switch). USE_FIREBASE_EMULATORS is false in every release build (`__DEV__`), so a release always gets the day.
 * iOS keeps the day: its tracking has no renewal of its own yet, so a short lease would end Live there.
 */
export const liveLeaseMs = (): number =>
  USE_FIREBASE_EMULATORS && Platform.OS === 'android' ? TEST_LIVE_LEASE_MS : LIVE_LEASE_MS;
