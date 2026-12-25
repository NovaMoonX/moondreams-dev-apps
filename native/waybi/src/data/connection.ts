import { getDatabase, onValue, ref } from '@react-native-firebase/database';
import { useEffect, useState } from 'react';

/** Out of touch this long before a screen says so: coming back to the app or a short gap reconnects sooner. */
const NO_SIGNAL_AFTER_MS = 10_000;

/** Whether the phone has been out of touch with the database for a while, so nothing it sends is arriving. */
export function useNoSignal(active: boolean): boolean {
  const [lost, setLost] = useState(false);
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = onValue(ref(getDatabase(), '.info/connected'), (snapshot) => {
      clearTimeout(timer);
      if (snapshot.val() === true) setLost(false);
      else timer = setTimeout(() => setLost(true), NO_SIGNAL_AFTER_MS);
    });
    return () => {
      clearTimeout(timer);
      stop();
      setLost(false);
    };
  }, [active]);
  return lost;
}
