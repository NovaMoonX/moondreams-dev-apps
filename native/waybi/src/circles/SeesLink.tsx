import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

// The way from a circle's page to **What a circle sees** (src/app/circles/[cid]/sees.tsx): breaks, Live and the places
// the circle hears about.
export function SeesLink({ cid, name }: { cid: string; name: string }) {
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  return (
    <Pressable
      testID='circle-sees-link'
      accessibilityRole='button'
      onPress={() => router.push({ pathname: '/circles/[cid]/sees', params: { cid } })}
      className='bg-muted min-h-[62px] flex-row items-center gap-2.5 rounded-[18px] px-4 py-3'
    >
      <View className='min-w-0 flex-1'>
        <Text className='font-sans-extrabold text-foreground text-base'>{`Take a break from ${name}`}</Text>
        <Text className='text-muted-foreground font-sans text-sm'>
          For an hour, till morning or till you&apos;re back
        </Text>
      </View>
      <ChevronRight size={16} color={muted} strokeWidth={2.5} />
    </Pressable>
  );
}
