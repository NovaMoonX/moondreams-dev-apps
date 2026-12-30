import { type Href, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { useShowError } from '@/debug/DebugDetails';
import { askForNotifications, skipAsk } from '@/lib/permissions';
import { Pip } from '@/art/WaybiArt';
import { AskScreen } from '@/permissions/AskScreen';
import { markOpened } from '@/permissions/shownThisRun';

// The notifications ask, as the canvas's OnbNotify board draws it, after the location ask so people know what
// alerts are for. Notifications are encouraged, not required: either answer goes on to `next`.

export default function NotifyAsk() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  // This screen has really opened: only now does Home stop asking for it (src/permissions/shownThisRun.ts).
  useFocusEffect(useCallback(() => markOpened('/notify-ask'), []));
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
      await askForNotifications();
      goOn();
    } catch (error) {
      showError("Couldn't ask about notifications. Try again.", error);
    } finally {
      setAsking(false);
    }
  };

  const notNow = async () => {
    try {
      await skipAsk('notifications');
    } catch (error) {
      showError("Couldn't save that. Waybi may ask again next time.", error);
    }
    goOn();
  };

  return (
    <AskScreen
      top='notify'
      title='Know when they get home'
      body='Waybi can tell you when someone gets to or leaves a place, like home or work.'
      extra={<SampleAlert />}
      lines={[
        { icon: 'bell', text: 'You only get the alerts you turn on.' },
        { icon: 'alerts', text: 'People can see the alerts you set about them.' },
        { icon: 'toggle', text: 'Turn any alert off whenever you like.' },
      ]}
      primary={{ label: 'Continue', onPress: ask, loading: asking }}
      onNotNow={notNow}
    />
  );
}

// The board's sample alert, tucked under Pip's disc. A hairline instead of the board's soft shadow: Waybi draws
// no shadows.
function SampleAlert() {
  return (
    <View
      accessible
      accessibilityLabel='For example, an alert that says Ash got home'
      className='bg-popover border-border -mt-11 w-[290px] flex-row items-center gap-2.5 self-center rounded-[18px] border px-[14px] py-2.5'
    >
      <View className='bg-dusk size-[34px] items-center justify-center rounded-[10px]'>
        <Pip size={28} />
      </View>
      <View className='min-w-0 flex-1'>
        <Text className='font-sans-extrabold text-muted-foreground text-xs'>Waybi · now</Text>
        <Text className='font-sans-bold text-foreground text-[15px]'>Ash got home</Text>
      </View>
    </View>
  );
}
