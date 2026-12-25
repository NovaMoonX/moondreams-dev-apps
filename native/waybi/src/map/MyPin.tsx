import { Image, Text, View } from 'react-native';

import { cn } from '@moondreams/native-ui';

import { toneFor } from '@/components/PersonRow';
import { photoUri, type StoredPhoto } from '@/photos/photoModel';

/**
 * Your own pin on the map: your initial on your own colored pin, as others see you, with a "You" tag so nobody wonders
 * whose pin it is (owner, Dec 22). Pip is Waybi's mascot and never stands for a person (owner, Dec 25: "Pip shouldn't
 * show twice"). Your photo takes the initial's place once you add one. The empty row under the pin matches the tag's
 * height, so the pin itself stays centered on your spot. Also shown on the components screen
 * (waybi://dev/components), since CI's emulator draws no map pins.
 */
export function MyPin({ uid, name, photo = null }: { uid: string; name: string | null; photo?: StoredPhoto | null }) {
  const initial = (name?.trim()[0] ?? '?').toUpperCase();
  return (
    <View accessibilityLabel='You, your spot on the map' testID='my-pin' className='items-center'>
      <View className='bg-primary h-4 justify-center rounded-full px-1.5'>
        <Text className='font-sans-extrabold text-primary-foreground text-[11px] leading-[14px]'>You</Text>
      </View>
      <View
        className={cn(
          'border-popover h-9 w-9 items-center justify-center overflow-hidden rounded-full border-[3px]',
          toneFor(uid),
        )}
      >
        {photo ? (
          <Image source={{ uri: photoUri(photo) }} accessibilityIgnoresInvertColors className='h-full w-full' />
        ) : (
          <Text className='font-sans-extrabold text-avatar-foreground text-sm'>{initial}</Text>
        )}
      </View>
      <View className='h-4' />
    </View>
  );
}
