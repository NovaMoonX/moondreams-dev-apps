import { Button } from '@moondreams/native-ui';
import type { NewsCard as News } from '@shared/whatsNew';
import { router } from 'expo-router';
import { X } from 'lucide-react-native';
import { type LayoutChangeEvent, Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { news } from './news';

// "New in Waybi" on the map, just above the people list (owner, Dec 25: "Small card"). It names one thing; See opens
// What's new, which puts the card away, and × puts it away too (docs/conventions/telling-people.md).
export function NewsCard({
  card,
  onLayout,
}: {
  card: News;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  return (
    <View
      testID='news-card'
      onLayout={onLayout}
      className='bg-popover border-border w-full max-w-[560px] flex-row items-center gap-1 rounded-[20px] border py-2 pl-4 pr-0.5'
    >
      <View className='min-w-0 flex-1'>
        <Text className='font-sans-extrabold text-foreground text-[15px]'>New in Waybi</Text>
        <Text className='text-muted-foreground font-sans text-[13px]'>{card.title}</Text>
      </View>
      <Button
        testID='news-card-see'
        size='sm'
        accessibilityLabel="See what's new"
        onPress={() => router.push('/whats-new')}
      >
        See
      </Button>
      <Pressable
        testID='news-card-close'
        accessibilityRole='button'
        accessibilityLabel='Close New in Waybi'
        onPress={news.close}
        className='size-12 shrink-0 items-center justify-center active:opacity-80'
      >
        <X size={18} color={muted} strokeWidth={2.5} />
      </Pressable>
    </View>
  );
}
