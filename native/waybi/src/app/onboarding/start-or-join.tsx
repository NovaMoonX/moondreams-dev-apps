import { Button, Screen } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { ChoiceRow } from '@/circles/parts';
import { skipCirclesForNow } from '@/onboarding/afterSignIn';
import { InviteScene } from '@/onboarding/scenes/InviteScene';

// The canvas's OnbStartJoin: the step after sign-in for someone in no circle yet, also reached from **Your circles**.
export default function StartOrJoin() {
  return (
    <Screen
      className='gap-5 px-6 pt-[72px]'
      footer={
        <Button
          variant='tertiary'
          className='w-full'
          onPress={() => {
            skipCirclesForNow();
            router.back();
          }}
        >
          Maybe later
        </Button>
      }
    >
      <InviteScene />
      <View className='gap-2.5 px-1'>
        <Text
          accessibilityRole='header'
          className='font-title text-foreground text-center text-[30px] leading-[35px]'
        >
          Start a circle or join one
        </Text>
        <Text className='text-muted-foreground text-center font-sans text-base leading-6'>
          Start your own and invite your people, or join one someone shared with
          you.
        </Text>
      </View>
      <View className='gap-2.5'>
        <ChoiceRow
          icon='plus'
          title='Start a circle'
          line='Name it, then invite people'
          onPress={() => router.push('/onboarding/start')}
        />
        <ChoiceRow
          icon='ticket'
          title='Join with an invite'
          line='Use a link or a code'
          onPress={() => router.push('/onboarding/join')}
        />
      </View>
    </Screen>
  );
}
