import { Button } from '@moondreams/native-ui';
import { type Href, router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { BackHandler, Platform, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { useMyCircleIds } from '@/data/circles';
import { useShowError } from '@/debug/DebugDetails';
import {
  fixRequired,
  type Missing,
  onLocationReady,
  requiredMissing,
  usePermissions,
} from '@/lib/permissions';
import { AskScreen } from '@/permissions/AskScreen';
import { markOpened } from '@/permissions/shownThisRun';
import {
  setWatchMode,
  useWatchMode,
} from '@/permissions/watchOnly';
import { useWatchOnlyChoice } from '@/permissions/useWatchOnlyChoice';

// The screen for when Waybi can't share: location is off (for Waybi or the whole phone), only while the app is open,
// or only approximate. It says what people lose, how to fix it, and opens the system's question or settings. It reads
// again whenever the app comes back to the front, and once everything is granted the person goes on by themselves,
// with tracking started while setting up or where Waybi stopped it. Reached from the location ask (with "Not now",
// going on to `next`), or brought back when a setting is turned down later, when only **Your account** goes past it.

const android = Platform.OS === 'android';
const settingsPage = android && Number(Platform.Version) >= 30;

type Copy = { title: string; body: string; step: string; button: string };

// iOS asks for location once; after that only its settings can change it, so the button says it opens them.
function copyFor(missing: Missing, canAsk: boolean, returning: boolean): Copy {
  const off = "Waybi can't see where you are";
  if (missing === 'location')
    return {
      title: off,
      body: "Your circles won't see you on the map or hear when you get home or leave until Waybi can use your location.",
      step: android
        ? 'Tap **Turn on location**, pick **While using the app** and keep **Precise** on.'
        : canAsk
          ? 'Tap **Turn on location** and pick **Allow While Using App**. When Waybi asks again, pick **Change to Always Allow**.'
          : 'Tap **Open settings**, then **Location**, pick **Always** and keep **Precise Location** on.',
      button: android || canAsk ? 'Turn on location' : 'Open settings',
    };
  if (missing === 'phone-location')
    return {
      title: off,
      body: "Location is off for your whole phone, so your circles won't see you on the map or hear when you get home or leave.",
      step: 'Tap **Turn on location** and switch on **Use location**.',
      button: 'Turn on location',
    };
  if (missing === 'precise')
    return {
      title: 'Waybi needs your exact spot',
      body: "With only a rough area, your people see you somewhere across town, and they won't hear when you get home.",
      step: android
        ? 'Tap **Turn on precise location** and pick **Precise**.'
        : 'Tap **Open settings**, then **Location**, and turn on **Precise Location**.',
      button: android ? 'Turn on precise location' : 'Open settings',
    };
  return {
    // Setting up, this is the last of the asks; coming back to it, it says what changed.
    title: returning ? off : 'One more step',
    body: returning
      ? 'Waybi sees where you are only while it is open now, so your people lose you as soon as you put your phone away.'
      : 'Right now Waybi sees where you are only while it is open, so your people lose you as soon as you put your phone away.',
    step: android
      ? settingsPage
        ? 'Tap **Open settings** and pick **Allow all the time**.'
        : 'Tap **Turn on location** and pick **Allow all the time**.'
      : 'Tap **Open settings**, then **Location**, and pick **Always**.',
    button: settingsPage || !android ? 'Open settings' : 'Turn on location',
  };
}

export default function LocationNeeded() {
  const { next, from } = useLocalSearchParams<{
    next?: string;
    from?: string;
  }>();
  // This screen has really opened: only now does Home stop asking for it (src/permissions/shownThisRun.ts).
  useFocusEffect(useCallback(() => markOpened('/location-needed'), []));
  const showError = useShowError();
  const state = usePermissions();
  const missing = state ? requiredMissing(state) : null;
  const [fixing, setFixing] = useState(false);
  const done = useRef(false);
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const { cids } = useMyCircleIds(uid);
  const watchMode = useWatchMode(uid);
  // Nobody goes past this screen by putting it off (owner, Dec 23): the way past is saying they only want to watch.
  // The one exception is someone who was watching and started sharing, sent here by the location ask: they go on, and
  // the map and Sharing nudge them instead.
  const canSkip = from === 'ask' && next !== undefined && Boolean(watchMode);
  // Sent here while setting up (by the location ask or by routing), rather than brought back after a setting changed.
  const settingUp = next !== undefined;
  const goOn = useCallback(() => {
    if (next) router.replace(next as Href);
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [next]);

  // Everything granted, here or in Settings: the person goes on, only while this screen is in front (granted with
  // **Your account** open over it, it goes on once that closes).
  useFocusEffect(
    useCallback(() => {
      if (!state || missing !== null || done.current) return;
      done.current = true;
      setWatchMode(null)
        .then(() => onLocationReady({ setup: settingUp }))
        .catch((error: unknown) =>
          showError("Couldn't start sharing your location. Try again.", error),
        )
        .finally(goOn);
    }, [state, missing, settingUp, goOn, showError]),
  );

  // Nothing goes past this screen when it was brought back: Back leaves Waybi. Only while it is in front, so Back on
  // **Your account** opened from here comes back here.
  useFocusEffect(
    useCallback(() => {
      if (canSkip) return;
      const subscription = BackHandler.addEventListener(
        'hardwareBackPress',
        () => {
          BackHandler.exitApp();
          return true;
        },
      );
      return () => subscription.remove();
    }, [canSkip]),
  );

  const copy = copyFor(
    missing ?? 'location',
    state?.canAskLocation ?? false,
    !settingUp,
  );
  const chooseWatchOnlyAsking = useWatchOnlyChoice(uid, cids);
  const watchOnly = async () => {
    try {
      await chooseWatchOnlyAsking();
    } catch (error) {
      showError("Couldn't save that. Try again.", error);
      return;
    }
    goOn();
  };

  const fix = async () => {
    setFixing(true);
    try {
      await fixRequired(missing ?? 'location');
    } catch (error) {
      showError(
        "Couldn't open your location settings. Open Waybi in your phone's settings instead.",
        error,
      );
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
          {
            icon: 'people',
            text: 'Until then, Waybi shares nothing with your circles.',
          },
        ]}
        primary={{ label: copy.button, onPress: fix, loading: fixing }}
        onNotNow={canSkip ? goOn : undefined}
        footerLink={
          watchMode === 'watching' ? undefined : (
            <Button
              testID='watch-only'
              variant='link'
              size='sm'
              className='self-center'
              onPress={watchOnly}
            >
              I only want to see my people
            </Button>
          )
        }
        below={
          // Nothing else is reachable from here while it blocks, so the account stays one tap away: signing out, and
          // the account's other choices, never wait on a permission.
          <View className='items-center'>
            <Button
              variant='link'
              size='sm'
              className='self-center'
              onPress={() => router.push('/account')}
            >
              Your account
            </Button>
          </View>
        }
      />
    </>
  );
}
