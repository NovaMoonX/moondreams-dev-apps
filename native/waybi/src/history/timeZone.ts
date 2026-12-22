import { getDatabase, ref, set } from '@react-native-firebase/database';
import { useEffect } from 'react';

// A person's day is worked out on the server in their own time zone (functions/src/apps/waybi/historyDays.ts, #1607),
// so the app tells it which zone the phone is in. Written once per launch and account, and again when it changes;
// a failed write is retried at the next launch, and until then the server keeps the last zone (UTC if none).

/** The phone's IANA time zone, such as America/New_York, or null where the runtime can't say. */
export function phoneTimeZone(): string | null {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof zone === 'string' && /^[A-Za-z0-9_+/-]{1,64}$/.test(zone)
      ? zone
      : null;
  } catch {
    return null;
  }
}

export function useRememberTimeZone(uid: string | null): void {
  useEffect(() => {
    const zone = phoneTimeZone();
    if (uid === null || zone === null) return;
    set(ref(getDatabase(), `waybi/history/${uid}/zone`), zone).catch(() => {});
  }, [uid]);
}
