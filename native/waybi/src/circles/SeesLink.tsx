import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { cn } from '@moondreams/native-ui';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { onBreak } from '@/data/breakTimes';
import type { CircleMember } from '@/data/sharing';
import { BreakIcon } from '@/ui/BreakIcon';

import { breakUntilLine } from './breakCopy';
import { useNowUntil } from './useCircleSees';

// The way from a circle's page to **What a circle sees** (src/app/circles/[cid]/sees.tsx): breaks, Live and the places
// the circle hears about. While a break runs it says until when, so the circle's page never offers one already on.
export function SeesLink({ cid, name, me }: { cid: string; name: string; me: CircleMember | null }) {
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const ink = String(useCSSVariable('--color-secondary-foreground') ?? '');
  const [nowMs] = useNowUntil([me]);
  const breakUntil = me && onBreak(me.breakUntil, nowMs) ? me.breakUntil : null;
  return (
    <Pressable
      testID='circle-sees-link'
      accessibilityRole='button'
      onPress={() => router.push({ pathname: '/circles/[cid]/sees', params: { cid } })}
      className={cn(
        'min-h-[62px] flex-row items-center gap-3 rounded-[18px] px-4 py-3',
        breakUntil !== null ? 'bg-secondary' : 'bg-muted',
      )}
    >
      <View
        className={cn(
          'size-10 items-center justify-center rounded-full',
          breakUntil !== null ? 'bg-popover' : 'bg-secondary',
        )}
      >
        <BreakIcon size={20} color={ink} strokeWidth={2} />
      </View>
      <View className='min-w-0 flex-1'>
        <Text className='font-sans-extrabold text-foreground text-base'>
          {breakUntil !== null ? `On a break ${breakUntilLine(breakUntil, nowMs)}` : `Take a break from ${name}`}
        </Text>
        <Text className='text-muted-foreground font-sans text-sm'>
          {breakUntil !== null ? `Tap to end your break from ${name}` : "For an hour, till morning or till you're back"}
        </Text>
      </View>
      <ChevronRight size={16} color={muted} strokeWidth={2.5} />
    </Pressable>
  );
}
