import { Button, Screen } from '@moondreams/native-ui';
import { Image, Linking, Text } from 'react-native';

/** Shown in place of the app when this install is older than the version gate allows. */
export function UpdateRequired({ minimum, storeUrl }: { minimum: string; storeUrl: string | null }) {
  return (
    <Screen
      scroll={false}
      className='items-center justify-center gap-4'
      footer={
        storeUrl ? (
          <Button testID='update-action' size='full' onPress={() => Linking.openURL(storeUrl)}>
            Update Waybi
          </Button>
        ) : undefined
      }
    >
      {/* Pip on the dusk purple, as on the splash. */}
      <Image source={require('../../assets/splash-icon.png')} className='size-28' accessibilityIgnoresInvertColors />
      <Text className='font-title text-foreground text-center text-2xl'>Time for an update</Text>
      <Text className='font-sans text-muted-foreground text-center text-base'>
        {`This version of Waybi is too old to keep your circles up to date. Version ${minimum} or newer is ready${storeUrl ? '.' : ' in your app store.'}`}
      </Text>
    </Screen>
  );
}
