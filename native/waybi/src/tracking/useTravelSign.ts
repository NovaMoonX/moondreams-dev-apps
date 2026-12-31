import { getDatabase, onValue, ref } from '@react-native-firebase/database';
import { useEffect } from 'react';

import { isTrackingAvailable, setTravelSign } from '../../modules/waybi-tracking';

/**
 * Keeps this phone following the person's own switch for the sign on their pin for how they get around (Nova's yes,
 * Dec 30, #1786): `waybi/settings/{uid}/travelSign`, which only they and our server read, missing means on. Off, the
 * phone never puts `travel` in its Live record, so nobody sees a sign. Both phones.
 */
export function useTravelSign(uid: string | null): void {
  useEffect(() => {
    if (!isTrackingAvailable || uid === null) return;
    return onValue(
      ref(getDatabase(), `waybi/settings/${uid}/travelSign`),
      (snap) => setTravelSign(snap.val() !== false),
      (error) => console.warn('Could not read the travel sign setting', error),
    );
  }, [uid]);
}
