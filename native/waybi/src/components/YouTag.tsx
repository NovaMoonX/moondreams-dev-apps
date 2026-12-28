import { Text, View } from 'react-native';

/** The small "You" that marks your own picture wherever it stands alone: your pin, and the way to your account. */
export const YouTag = () => (
  <View className='bg-primary h-4 justify-center rounded-full px-1.5'>
    <Text maxFontSizeMultiplier={1} className='font-sans-extrabold text-primary-foreground text-[11px] leading-[14px]'>
      You
    </Text>
  </View>
);
