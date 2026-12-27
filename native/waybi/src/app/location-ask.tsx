import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { useShowError } from '@/debug/DebugDetails';
import { askForLocation, onLocationReady, requiredMissing, skipAsk } from '@/lib/permissions';
import { AskScreen } from '@/permissions/AskScreen';

// The location ask, as the canvas's ScreenPermission board (and OnbLocation, the same board in onboarding) draws it.
// Continue shows the system's questions; once everything Waybi needs is granted, tracking starts and the person goes
// on to `next`. Anything short of that goes to the screen that says what is missing.

export default function LocationAsk() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const showError = useShowError();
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
        await onLocationReady({ setup: true });
        goOn();
      } else {
        router.replace({ pathname: '/location-needed', params: { ...(next ? { next } : {}), from: 'ask' } });
      }
    } catch (error) {
      showError("Couldn't ask for your location. Try again.", error);
    } finally {
      setAsking(false);
    }
  };

  const notNow = async () => {
    try {
      await skipAsk('location');
    } catch (error) {
      showError("Couldn't save that. Waybi may ask again next time.", error);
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
        { icon: 'battery', text: 'It checks in only as often as it needs to, so your battery lasts.' },
      ]}
      primary={{ label: 'Continue', onPress: ask, loading: asking }}
      onNotNow={notNow}
    />
  );
}
