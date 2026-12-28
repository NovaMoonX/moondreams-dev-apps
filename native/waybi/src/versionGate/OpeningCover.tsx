import type { ReactNode } from 'react';
import { Image, View } from 'react-native';

import { useVersionGate } from './versionGate';

/**
 * The app, with Pip over it while the server says whether this version may still be used, so an old version never
 * shows its map before "Time for an update" (owner, Dec 28). The app loads underneath, so nothing waits for it. Pip
 * looks as on the splash (app.config.js: 160 wide, centered, on the app's background).
 */
export function OpeningCover({ children }: { children: ReactNode }) {
  const gate = useVersionGate();
  const covered = !gate.updateRequired && gate.covered;
  return (
    <View className='bg-background flex-1'>
      <View
        className='flex-1'
        importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={covered}
      >
        {children}
      </View>
      {covered ? <PipOverApp /> : null}
    </View>
  );
}

/** Pip on the app's background, over everything. On its own so dev/opening can hold it still for a picture. */
export function PipOverApp() {
  return (
    <View testID='opening-cover' className='bg-background absolute inset-0 items-center justify-center'>
      <Image
        source={require('../../assets/splash-icon.png')}
        className='size-40'
        resizeMode='contain'
        fadeDuration={0}
        accessibilityLabel='Opening Waybi'
      />
    </View>
  );
}
