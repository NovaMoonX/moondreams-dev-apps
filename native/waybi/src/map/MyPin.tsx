import { Image, Text, View } from 'react-native';

import { Pip } from '@/art/WaybiArt';
import { photoUri, type StoredPhoto } from '@/photos/photoModel';

/**
 * Your own pin on the map: Pip with a "You" tag, so nobody wonders whose owl it is (owner, Dec 22); your photo takes Pip's
 * place once you add one. The empty row under the pin matches the tag's height, so the pin itself stays centered
 * on your spot. Also shown on the components screen (waybi://dev/components), since CI's emulator draws no map pins.
 */
export function MyPin({ photo = null }: { photo?: StoredPhoto | null }) {
  return (
    <View accessibilityLabel='You, your spot on the map' testID='my-pin' className='items-center'>
      <View className='bg-primary h-4 justify-center rounded-full px-1.5'>
        <Text className='font-sans-extrabold text-primary-foreground text-[11px] leading-[14px]'>You</Text>
      </View>
      <View className='bg-dusk border-popover h-9 w-9 items-center justify-center overflow-hidden rounded-full border-[3px]'>
        {/* Your photo in place of Pip, once you've added one (Your account). */}
        {photo ? (
          <Image source={{ uri: photoUri(photo) }} accessibilityIgnoresInvertColors className='h-full w-full' />
        ) : (
          <Pip size={26} />
        )}
      </View>
      <View className='h-4' />
    </View>
  );
}
