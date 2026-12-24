import { getDatabase, onValue, ref } from '@react-native-firebase/database';
import { useEffect, useState } from 'react';

import { readZone } from './theirTime';

// A person's time zone, for the line on their page (src/person/theirTime.ts, #1791). Their phone saves it for day
// history at `waybi/history/{uid}/zone`; the database rules let only the owner and people who see their spot (On the
// map, Live or a running one-to-one share) read that one value, never the rest of `waybi/history`. Anyone else is
// refused, which is no failure here: the page then shows no line, as it does for a zone Waybi can't read.

/** The zone for `uid` while `on`, or null when there is none, it can't be read or `on` is false. */
export function useTheirZone(uid: string | null, on: boolean): string | null {
  const [zone, setZone] = useState<{ uid: string; zone: string | null } | null>(null);
  useEffect(() => {
    if (uid === null || !on) return;
    return onValue(
      ref(getDatabase(), `waybi/history/${uid}/zone`),
      (snapshot) => setZone({ uid, zone: readZone(snapshot.val()) }),
      () => setZone({ uid, zone: null }),
    );
  }, [uid, on]);
  return zone !== null && zone.uid === uid ? zone.zone : null;
}
