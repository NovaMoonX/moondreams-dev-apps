import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { useShowError } from '@/debug/DebugDetails';
import {
  askForLocation,
  onLocationReady,
  requiredMissing,
  skipAsk,
} from '@/lib/permissions';
import { AskScreen } from '@/permissions/AskScreen';
import {
  chooseWatchOnly,
  setWatchMode,
  useWatchMode,
} from '@/permissions/watchOnly';
import { useAuth } from '@/auth/AuthProvider';
import { useMyCircleIds } from '@/data/circles';
import { Button } from '@moondreams/native-ui';

// The location ask, as the canvas's ScreenPermission board (and OnbLocation, the same board in onboarding) draws it.
// Continue shows the system's questions; once everything Waybi needs is granted, tracking starts and the person goes
// on to `next`. Anything short of that goes to the screen that says what is missing.

export default function LocationAsk() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const showError = useShowError();
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const { cids } = useMyCircleIds(uid);
  const watchMode = useWatchMode(uid);
  const [asking, setAsking] = useState(false);
  const goOn = () => {
    if (next) router.replace(next as Href);
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const ask = async () => {
    setAsking(true);
    try {
      const state = await askForLocation();
      if (requiredMissing(state) === null) {
        await setWatchMode(null);
        await onLocationReady({ setup: true });
        goOn();
      } else {
        router.replace({
          pathname: '/location-needed',
          params: { ...(next ? { next } : {}), from: 'ask' },
        });
      }
    } catch (error) {
      showError("Couldn't ask for your location. Try again.", error);
    } finally {
      setAsking(false);
    }
  };

  // Not now is only for someone who was watching and started sharing: they go on, and the map and Sharing nudge.
  // Everyone else's way past this ask is saying they only want to watch (owner, Dec 23).
  const notNow = async () => {
    try {
      await skipAsk('location');
    } catch (error) {
      showError("Couldn't save that. Waybi may ask again next time.", error);
    }
    goOn();
  };

  // Only watching: nothing is asked, and each circle they're in sees them as Hidden. They still see everyone.
  const watchOnly = async () => {
    try {
      await skipAsk('location');
      await chooseWatchOnly(uid, cids);
    } catch (error) {
      showError("Couldn't save that. Try again.", error);
      return;
    }
    goOn();
  };

  return (
    <AskScreen
      title='Waybi keeps an eye out'
      body='To share where you are with the people you pick, Waybi needs your location, also when the app is closed.'
      lines={[
        { icon: 'people', text: 'Only people you choose can see you.' },
        { icon: 'pause', text: 'Pause or stop sharing any time.' },
        {
          icon: 'battery',
          text: 'It checks in only as often as it needs to, so your battery lasts.',
        },
      ]}
      primary={{ label: 'Continue', onPress: ask, loading: asking }}
      onNotNow={watchMode ? notNow : undefined}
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
    />
  );
}
