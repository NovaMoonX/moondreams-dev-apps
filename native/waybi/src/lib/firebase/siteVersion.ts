import { getDatabase, onValue, ref } from '@react-native-firebase/database';

/** Listens to the site's published version at `appVersion`, which anyone may read, signed in or not (database.rules.json). */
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
