import { type Href, router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform } from 'react-native';

import { useShowError } from '@/debug/DebugDetails';
import { fixRequired, type Missing, onLocationReady, requiredMissing, usePermissions } from '@/lib/permissions';
import { AskScreen } from '@/permissions/AskScreen';

// The screen for when Waybi can't share: location is off, only while the app is open, or only approximate. It says
// what people lose, how to fix it, and opens the system's question or settings. It reads again whenever the app comes
// back to the front, and once everything is granted, tracking starts and the person goes on by themselves.
// Reached from the location ask (with "Not now", going on to `next`), or brought back when a setting is turned down
// later, when nothing goes past it.

const android = Platform.OS === 'android';
const settingsPage = android && Number(Platform.Version) >= 30;

const COPY: Record<Missing, { title: string; body: string; step: string; button: string }> = {
  location: {
    title: "Waybi can't see where you are",
    body: "Your circles won't see you on the map or hear when you get home or leave until Waybi can use your location.",
    step: android
      ? 'Tap **Turn on location**, pick **While using the app** and keep **Precise** on.'
      : 'Tap **Turn on location**, then pick **Always** and keep **Precise Location** on.',
    button: 'Turn on location',
  },
  precise: {
    title: 'Waybi needs your exact spot',
    body: "With only a rough area, your people see you somewhere across town, and they won't hear when you get home.",
    step: android
      ? 'Tap **Turn on precise location** and pick **Precise**.'
      : 'In settings, tap **Location** and turn on **Precise Location**.',
    button: android ? 'Turn on precise location' : 'Open settings',
  },
  always: {
    title: 'One more step',
    body: 'Right now Waybi sees where you are only while it is open, so your people lose you as soon as you put your phone away.',
    step: android
      ? settingsPage
        ? 'Tap **Open settings** and pick **Allow all the time**.'
        : 'Tap **Turn on location** and pick **Allow all the time**.'
      : 'In settings, tap **Location** and pick **Always**.',
    button: settingsPage || !android ? 'Open settings' : 'Turn on location',
  },
};

export default function LocationNeeded() {
  const { next, from } = useLocalSearchParams<{ next?: string; from?: string }>();
  const showError = useShowError();
  const state = usePermissions();
  const missing = state ? requiredMissing(state) : null;
  const [fixing, setFixing] = useState(false);
  const done = useRef(false);
  // Only the location ask's refusal lets people go on; a setting turned down later keeps them here.
  const canSkip = from === 'ask' && next !== undefined;
  const goOn = useCallback(() => {
    if (next) router.replace(next as Href);
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [next]);

  // Everything granted, here or in Settings: tracking starts and the person goes on.
  useEffect(() => {
    if (!state || missing !== null || done.current) return;
    done.current = true;
    onLocationReady()
      .catch((error: unknown) => showError("Couldn't start sharing your location. Try again.", error))
      .finally(goOn);
  }, [state, missing, goOn, showError]);

  // Nothing goes past this screen when it was brought back: Back leaves Waybi.
  useEffect(() => {
    if (canSkip) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      BackHandler.exitApp();
      return true;
    });
    return () => subscription.remove();
  }, [canSkip]);

  const copy = COPY[missing ?? 'location'];
  const fix = async () => {
    setFixing(true);
    try {
      await fixRequired(missing ?? 'location');
    } catch (error) {
      showError("Couldn't open your location settings. Open Waybi in your phone's settings instead.", error);
    } finally {
      setFixing(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: canSkip }} />
      <AskScreen
        title={copy.title}
        body={copy.body}
        lines={[
          { icon: 'pin', text: copy.step },
          { icon: 'people', text: 'Until then, Waybi shares nothing with your circles.' },
        ]}
        primary={{ label: copy.button, onPress: fix, loading: fixing }}
        onNotNow={canSkip ? goOn : undefined}
      />
    </>
  );
}
