import { useEffect, useState } from 'react';

import { getLastTrackedPoint, isTrackingAvailable } from '../../modules/waybi-tracking';
import { MY_FIX_POLL_MS, type PhoneFix } from './mySpotPick';

/**
 * This phone's latest accepted fix, read from tracking every second while the map is in front (src/map/mySpotPick.ts).
 * Null where tracking isn't on this build or has no fix yet. Reads stay on the phone: nothing is sent.
 */
export function useMyFix(inFront: boolean): PhoneFix | null {
  const [fix, setFix] = useState<PhoneFix | null>(null);
  useEffect(() => {
    if (!inFront || !isTrackingAvailable) return;
    let stopped = false;
    const read = async () => {
      try {
        // The last fix alone: the full status also counts the stored points, which isn't needed each second.
        const point = getLastTrackedPoint();
        if (stopped || point === null) return;
        setFix((now) =>
          now !== null && now.atMs === point.atMs
            ? now
            : { atMs: point.atMs, lat: point.lat, lon: point.lon, accuracyM: point.accuracyM },
        );
      } catch {
        // Tracking not started yet: the uploaded spot stands in until it is.
      }
    };
    void read();
    const timer = setInterval(read, MY_FIX_POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [inFront]);
  return fix;
}
