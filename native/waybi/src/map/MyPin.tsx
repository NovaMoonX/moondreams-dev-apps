import { Text, View } from 'react-native';

import { PersonAvatar } from '@/components/PersonRow';
import type { StoredPhoto } from '@/photos/photoModel';

/**
 * Your own pin on the map: the same pin your circles see (your photo, or your initial on your own color, with the same
 * light border and size as everyone's), with a small "You" tag above it so nobody wonders whose pin it is (owner,
 * Dec 22). Pip is Waybi's mascot and never stands for a person (owner, Dec 25). The empty row under the pin matches
 * the tag's height, so the pin itself stays centered on your spot. Also shown on the components screen
 * (waybi://dev/components), since CI's emulator draws no map pins.
 */
export function MyPin({ uid, name, photo = null }: { uid: string; name: string | null; photo?: StoredPhoto | null }) {
  return (
    <View accessibilityLabel='You, your spot on the map' testID='my-pin' className='items-center'>
      <View className='bg-primary h-4 justify-center rounded-full px-1.5'>
        <Text className='font-sans-extrabold text-primary-foreground text-[11px] leading-[14px]'>You</Text>
      </View>
      <PersonAvatar uid={uid} name={name} freshness='recent' photo={photo} onMap />
      <View className='h-4' />
    </View>
  );
}
