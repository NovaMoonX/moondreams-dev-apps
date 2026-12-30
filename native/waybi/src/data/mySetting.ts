import { getDatabase, onValue, ref, set } from '@react-native-firebase/database';
import { useEffect, useState } from 'react';

import { useShowError } from '@/debug/DebugDetails';

/**
 * One of the person's own on or off settings, `waybi/settings/{uid}/{name}`, which only they read and write. Null until
 * it's read; `ifMissing` is what an account that never touched it has. A change shows at once and goes back, with an
 * error, if it can't be saved.
 */
export function useMySetting(uid: string, name: 'quietAlerts' | 'lookAlerts', ifMissing: boolean) {
  const [on, setOn] = useState<boolean | null>(null);
  const showError = useShowError();
  useEffect(
    () =>
      onValue(
        ref(getDatabase(), `waybi/settings/${uid}/${name}`),
        (snap) => setOn(typeof snap.val() === 'boolean' ? snap.val() : ifMissing),
        (error) => showError("Couldn't read this setting.", error),
      ),
    [uid, name, ifMissing, showError],
  );
  const change = (next: boolean) => {
    setOn(next);
    set(ref(getDatabase(), `waybi/settings/${uid}/${name}`), next).catch((error) => {
      setOn(!next);
      showError("Couldn't save this setting. Try again.", error);
    });
  };
  return { on, change };
}
