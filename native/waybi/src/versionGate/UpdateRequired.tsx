import { Button, Screen } from '@moondreams/native-ui';
import * as Application from 'expo-application';
import { Image, Linking, Platform, Text } from 'react-native';

import { webFallbackFor } from './storeLink';

/**
 * Shown in place of the app when this install is older than the version gate allows. Always with its button, so the
 * screen is never a dead end (owner, Dec 25: "Keep these screens actionable").
 */
export function UpdateRequired({ minimum, storeUrl }: { minimum: string; storeUrl: string }) {
  return (
    <Screen
      scroll={false}
      className='items-center justify-center gap-4'
      footer={
        <Button testID='update-waybi' size='full' onPress={() => openStore(storeUrl)}>
          Update Waybi
        </Button>
      }
    >
      {/* Pip on the dusk purple, as on the splash. */}
      <Image source={require('../../assets/splash-icon.png')} className='size-28' accessibilityIgnoresInvertColors />
      <Text className='font-title text-foreground text-center text-2xl'>Time for an update</Text>
      <Text className='font-sans text-muted-foreground text-center text-base'>
        {`This version of Waybi is too old to keep your circles up to date. Version ${minimum} or newer is ready.`}
      </Text>
    </Screen>
  );
}

/** Opens the store link, or, if the phone can't open it, a web page that leads to the same place. */
async function openStore(storeUrl: string) {
  try {
    await Linking.openURL(storeUrl);
  } catch {
    await Linking.openURL(webFallbackFor(Platform.OS, Application.applicationId ?? 'dev.moondreams.waybi')).catch(
      () => undefined,
    );
  }
}
