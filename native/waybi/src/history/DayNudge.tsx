import { Button } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { X } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';

import { useDayNudgeClosed, useShareStart } from './dayChoices';

// The map's one-time card (owner, Dec 25, drawing 3a): "Share your day with Family?", what they'd see, and Choose who
// sees it, which opens "Share your day too?". Closed with ×, it never comes back on this phone; the quiet line on
// **Your day** and in **Sharing** stays. Shown only while day sharing hasn't started.

export function DayNudge({ circleName }: { circleName: string }) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const start = useShareStart(uid);
  const [closed, close] = useDayNudgeClosed(uid);
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  if (start.value !== null || closed !== false || !circleName) return null;
  return (
    <View
      testID='day-nudge'
      className='bg-popover border-border gap-3 rounded-[20px] border p-4'
    >
      <View className='flex-row items-start gap-2'>
        <View className='min-w-0 flex-1 gap-1'>
          <Text className='font-sans-extrabold text-foreground text-base'>{`Share your day with ${circleName}?`}</Text>
          <Text className='text-muted-foreground font-sans text-sm leading-5'>
            They&apos;d see where you stopped, for how long, and how you got
            between stops. Never your route.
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
      <View className='flex-row'>
        <Button
          testID='day-nudge-choose'
          size='sm'
          onPress={() => router.push('/share-day')}
        >
          Choose who sees it
        </Button>
      </View>
    </View>
  );
}
