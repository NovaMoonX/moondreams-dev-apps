import AsyncStorage from '@react-native-async-storage/async-storage';

import { createStore, useStore } from '@/lib/valueStore';

// **Shake to report** on Your account, kept on this phone and on until someone turns it off.

const KEY = 'waybi:shake-to-report';
const setting = createStore(true);

AsyncStorage.getItem(KEY)
  .then((saved) => {
    if (saved === 'off') setting.set(false);
  })
  .catch((error: unknown) => console.warn('Waybi could not read the shake setting', error));

export const useShakeSetting = () => useStore(setting);

/** Changes at once; a failed save only means the old choice after a restart. */
export function setShakeSetting(isOn: boolean): Promise<void> {
  setting.set(isOn);
  return AsyncStorage.setItem(KEY, isOn ? 'on' : 'off');
}
