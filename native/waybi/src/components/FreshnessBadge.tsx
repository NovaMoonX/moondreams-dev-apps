import { Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { type Freshness, formatAge } from '@/data/freshness';
import { BreakIcon } from '@/ui/BreakIcon';

type Props = { freshness: Freshness; spotMs: number | null; nowMs: number };

/**
 * The right-hand end of a person's row: the spot's age (amber once it's getting old), and **Break** with the break
 * icon while they take one. A green dot and **Live** are only for a Live sharer whose updates keep coming (`src/live/liveDot.ts`).
 */
export function FreshnessBadge({ freshness, spotMs, nowMs }: Props) {
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  if (freshness === 'live') {
    return (
      <View className='flex-row items-center gap-1.5' accessibilityLabel='Live now'>
        <View className='bg-live h-2 w-2 rounded-full' />
        <Text className='font-sans-extrabold text-live text-[13px]'>Live</Text>
      </View>
    );
  }
  if (freshness === 'break') {
    return (
      <View className='flex-row items-center gap-1.5'>
        <BreakIcon size={16} color={muted} strokeWidth={2.2} />
        <Text className='font-sans-bold text-muted-foreground text-[13px]'>Break</Text>
      </View>
    );
  }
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
