import AsyncStorage from '@react-native-async-storage/async-storage';

// Whether the first tap of **Check in** was explained (#2087), on this phone only and never sent anywhere. Kept once
// they ask; Not now keeps nothing, so the next tap explains again. Signing out and deleting the account clear it, and
// so does deleting the app.

const KEY = 'waybi:check-in-intro';

// null until the phone's answer is read, which counts as not explained: an ask never goes out unexplained.
let explained: boolean | null = null;

AsyncStorage.getItem(KEY)
  .then((value) => {
    explained ??= value === 'true';
  })
  .catch((error: unknown) => {
    // Unreadable: it's explained once more, and nothing else depends on it.
    console.warn('Waybi could not read whether Check in was explained', error);
  });

export const isCheckInExplained = (): boolean | null => explained;

export function markCheckInExplained(): void {
  explained = true;
  AsyncStorage.setItem(KEY, 'true').catch((error: unknown) =>
    console.warn('Waybi could not remember that Check in was explained', error),
  );
}

export async function forgetCheckInExplained(): Promise<void> {
  explained = false;
  await AsyncStorage.removeItem(KEY).catch(() => undefined);
}
