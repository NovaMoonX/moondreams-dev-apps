import { Button, Screen } from '@moondreams/native-ui';
import { useState } from 'react';
import { Image, Text, View } from 'react-native';

import { BreakFromAll } from '@/circles/BreakFromAll';
import { useShowError } from '@/debug/DebugDetails';

import { openStore, type Store } from './versionGate';

/** Shown in place of the app when this install is older than the version gate allows. */
export function UpdateRequired({ installed, minimum, store }: { installed: string; minimum: string; store: Store }) {
  const showError = useShowError();
  const [opening, setOpening] = useState(false);
  const update = () => {
    setOpening(true);
    openStore(store.urls)
      .catch((error) => showError(`Couldn't open ${store.name}. Open it and update Waybi there.`, error))
      .finally(() => setOpening(false));
  };
  return (
    <Screen
      scroll={false}
      className='items-center justify-center gap-4'
      footer={
        <View className='gap-2'>
          <Button testID='update-action' size='full' loading={opening} onPress={update}>
            Update Waybi
          </Button>
          {/* Until Waybi is updated, the phone may keep sharing where it is: a way to stop that (#1912). */}
          <BreakFromAll after='After you update' testID='update-break' />
        </View>
      }
    >
      {/* Pip on the dusk purple, as on the splash. */}
      <Image source={require('../../assets/splash-icon.png')} className='size-28' accessibilityIgnoresInvertColors />
      <Text className='font-title text-foreground text-center text-2xl'>Time for an update</Text>
      <Text className='font-sans text-muted-foreground text-center text-base'>
        Waybi has a newer version that keeps your circles up to date. Tap{' '}
        <Text className='font-sans-bold text-foreground'>Update Waybi</Text> to get it from {store.name}.
      </Text>
      <Text className='font-sans text-muted-foreground text-center text-sm'>
        {`This phone has version ${installed}, and Waybi needs ${minimum} or newer.`}
      </Text>
    </Screen>
  );
}
