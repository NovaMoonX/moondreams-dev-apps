import { Text, View } from 'react-native';

import { Pip } from '@/onboarding/Pip';

/**
 * Your own pin on the map: Pip with a "You" tag, so nobody wonders whose owl it is (owner, Dec 22); a photo takes Pip's
 * place once people can add one. The empty row under the pin matches the tag's height, so the pin itself stays centered
 * on your spot. Also shown on the components screen (waybi://dev/components), since CI's emulator draws no map pins.
 */
export function MyPin() {
  return (
    <View accessibilityLabel='You, your spot on the map' testID='my-pin' className='items-center'>
      <View className='bg-primary h-4 justify-center rounded-full px-1.5'>
        <Text className='font-sans-extrabold text-primary-foreground text-[11px] leading-[14px]'>You</Text>
      </View>
      <View className='bg-dusk border-popover h-9 w-9 items-center justify-center rounded-full border-[3px]'>
        <Pip size={26} />
      </View>
      <View className='h-4' />
    </View>
  );
}
