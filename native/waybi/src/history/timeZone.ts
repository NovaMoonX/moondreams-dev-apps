import { getDatabase, ref, set } from '@react-native-firebase/database';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

// A person's day is worked out on the server in their own time zone (functions/src/apps/waybi/historyDays.ts, #1607),
// so the app tells it which zone the phone is in: once per launch and account, and again whenever the app comes back
// to the front in another zone (a trip). A failed write is tried again then; meanwhile the server keeps the last zone
// (UTC if none).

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
  const written = useRef<string | null>(null);
  useEffect(() => {
    written.current = null;
    if (uid === null) return;
    const write = () => {
      const zone = phoneTimeZone();
      if (zone === null || zone === written.current) return;
      written.current = zone;
      set(ref(getDatabase(), `waybi/history/${uid}/zone`), zone).catch(
        (error) => {
          written.current = null;
          console.warn(
            'Could not save the time zone for day history; trying again next time Waybi opens',
            error,
          );
        },
      );
    };
    write();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') write();
    });
    return () => sub.remove();
  }, [uid]);
}
