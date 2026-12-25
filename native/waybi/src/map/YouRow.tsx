import { Image, Pressable, Text, View } from 'react-native';

import { Pip } from '@/art/WaybiArt';
import { type Freshness, formatAge } from '@/data/freshness';
import { photoUri, type StoredPhoto } from '@/photos/photoModel';

type Props = {
  photo: StoredPhoto | null;
  /** Your own spot's freshness and time, as your circles see it; null when your phone hasn't sent one. */
  freshness: Freshness;
  spotMs: number | null;
  nowMs: number;
  /** Where you are in words, from the same rules as everyone else's line (`whereLine`). */
  where: string | null;
  onPress: () => void;
};

/**
 * You, at the bottom of the map's list (Nova, Dec 24: a way to find yourself, quieter than everyone else): your photo
 * or Pip, smaller, in plain gray words, and a tap zooms the map to your spot, as the round button by the map does.
 */
export function YouRow({ photo, freshness, spotMs, nowMs, where, onPress }: Props) {
  const old = freshness === 'gettingOld' || freshness === 'lastKnown';
  const line =
    spotMs === null
      ? 'Your spot shows here once your phone sends one'
      : old
        ? `Your circles see where you were ${formatAge(spotMs, nowMs).toLowerCase()}`
        : (where ?? 'Your spot on the map');
  return (
    <Pressable
      testID='you-row'
      accessibilityRole='button'
      accessibilityLabel={`You. ${line}. Show me on the map`}
      onPress={onPress}
      className='min-h-14 flex-row items-center gap-3.5 py-2 active:opacity-70'
    >
      <View className='w-11 items-center'>
        <View className='bg-dusk h-8 w-8 items-center justify-center overflow-hidden rounded-full'>
          {photo ? (
            <Image source={{ uri: photoUri(photo) }} accessibilityIgnoresInvertColors className='h-full w-full' />
          ) : (
            <Pip size={22} />
          )}
        </View>
      </View>
      <View className='flex-1'>
        <Text className='font-sans-bold text-muted-foreground text-base'>You</Text>
        <Text numberOfLines={2} className={old ? 'font-sans-bold text-stale text-sm' : 'font-sans text-muted-foreground text-sm'}>
          {line}
        </Text>
      </View>
    </Pressable>
  );
}
