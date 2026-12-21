import { Text, View } from 'react-native';

import { type Freshness, formatAge } from '@/data/freshness';

type Props = { freshness: Freshness; spotMs: number | null; nowMs: number };

/**
 * The right-hand end of a person's row: the spot's age (amber once it's getting old), and **Break** with no dot while
 * they take one. A green dot and **Live** are kept for the Live sharing level, which nobody is on yet
 * (`src/data/freshness.ts`).
 */
export function FreshnessBadge({ freshness, spotMs, nowMs }: Props) {
  if (freshness === 'live') {
    return (
      <View className='flex-row items-center gap-1.5' accessibilityLabel='Live now'>
        <View className='bg-live h-2 w-2 rounded-full' />
        <Text className='font-sans-extrabold text-live text-[13px]'>Live</Text>
      </View>
    );
  }
  if (freshness === 'break') return <Text className='font-sans-bold text-muted-foreground text-[13px]'>Break</Text>;
  if (freshness === 'none' || spotMs === null) return null;
  return (
    <Text
      className={
        freshness === 'gettingOld'
          ? 'font-sans-extrabold text-stale text-[13px]'
          : 'font-sans-bold text-muted-foreground text-[13px]'
      }
    >
      {formatAge(spotMs, nowMs)}
    </Text>
  );
}
