import { router } from 'expo-router';
import { X } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';

import { useDayNudgeClosed, useShareStart } from './dayChoices';

// The map's one-time card (plan.md, drawing 3): "Share your day with Family?" and what they'd see. Tapping the card opens
// "Share your day too?"; it has no button of its own, since a closable card with one reads as the way to close it (the
// owner, Dec 31). Closed with ×, it never comes back on this phone; the line on **Your day** and in **Sharing** stays.
// Shown only while day sharing hasn't started.

export function DayNudge({ circleName }: { circleName: string }) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const start = useShareStart(uid);
  const [closed, close] = useDayNudgeClosed(uid);
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  if (start.value !== null || closed !== false || !circleName) return null;
  return (
    <Pressable
      testID='day-nudge'
      accessibilityRole='button'
      accessibilityLabel={`Share your day with ${circleName}? Opens who sees your day.`}
      onPress={() => router.push('/share-day')}
      className='bg-popover border-border gap-3 rounded-[20px] border p-4'
    >
      <View className='flex-row items-start gap-2'>
        <View className='min-w-0 flex-1 gap-1'>
          <Text className='font-sans-extrabold text-foreground text-base'>{`Share your day with ${circleName}?`}</Text>
          <Text className='text-muted-foreground font-sans text-sm leading-5'>
            They&apos;d see where you stopped and the way you went, only for
            times they could see you on the map. Tap to choose.
          </Text>
        </View>
        <Pressable
          testID='day-nudge-close'
          accessibilityRole='button'
          accessibilityLabel='Close, and stop asking'
          onPress={close}
          className='-mt-2 -mr-2 h-11 w-11 items-center justify-center rounded-full'
        >
          <X color={muted} size={20} />
        </Pressable>
      </View>
    </Pressable>
  );
}
