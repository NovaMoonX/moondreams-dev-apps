import { Button } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { X } from 'lucide-react-native';
import { type LayoutChangeEvent, Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { saveArrivalsAnswer } from '@/data/arrivals';

// The question about arrivals on the map, where "New in Waybi" sits (owner, Dec 28). See opens it; × is a no, and
// leaves the row on Sharing. The words stay this short so the card is one row high at large text.
export function ArrivalsCard({ uid, onLayout }: { uid: string; onLayout?: (event: LayoutChangeEvent) => void }) {
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  // The card goes at once, and the save goes up with the next signal. Not saved after all, it comes back.
  const close = () =>
    void saveArrivalsAnswer(uid, false).catch((error: unknown) =>
      console.warn('Waybi has not saved yet that the question about arrivals was closed', error),
    );
  return (
    <View
      testID='arrivals-card'
      onLayout={onLayout}
      className='bg-popover border-border w-full max-w-[560px] flex-row items-center gap-1 rounded-[20px] border py-2 pl-4 pr-0.5'
    >
      <View className='min-w-0 flex-1'>
        <Text className='font-sans-extrabold text-foreground text-[15px]'>When you arrive</Text>
        <Text className='text-muted-foreground font-sans text-[13px]'>Can your circles know?</Text>
      </View>
      <Button
        testID='arrivals-card-see'
        size='sm'
        accessibilityLabel='Choose if your circles can know when you arrive'
        onPress={() => router.push('/arrivals')}
      >
        See
      </Button>
      <Pressable
        testID='arrivals-card-close'
        accessibilityRole='button'
        accessibilityLabel="Close, and don't let circles know"
        onPress={close}
        className='size-12 shrink-0 items-center justify-center active:opacity-80'
      >
        <X size={18} color={muted} strokeWidth={2.5} />
      </Pressable>
    </View>
  );
}
