import { getDatabase, onValue, ref } from '@react-native-firebase/database';

/** Listens to the site's published version at `appVersion`, the one Realtime Database path anyone may read. */
export function watchSiteVersion(onChange: (version: string | null) => void, onError: (error: Error) => void) {
  return onValue(
    ref(getDatabase(), 'appVersion'),
    (snapshot) => {
      const value = snapshot.val();
      onChange(typeof value === 'string' ? value : null);
    },
    onError,
  );
}
