import { Button, Screen } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { PhotoCircle, usePhotoActions } from '@/photos/YourPhoto';

// After your first circle (owner, Dec 22): a skippable step to add your photo, so the people in your circles know your
// pin is you. Your account has the same choice later. Then the phone number step, if there's no number yet.
export default function AddPhoto() {
  const { user } = useAuth();
  const { photo, loaded, busy, pick } = usePhotoActions();

  const goOn = () => {
    router.back();
    if (!user?.phoneNumber) router.push({ pathname: '/add-phone', params: { from: 'onboarding' } });
  };

  return (
    <Screen
      className='items-center gap-6 px-6 pt-[72px]'
      footer={
        <View className='gap-2'>
          {photo ? (
            <Button size='full' onPress={goOn}>
              Continue
            </Button>
          ) : (
            <Button
              size='full'
              loading={busy || !loaded}
              onPress={() => void pick().then((saved) => saved && goOn())}
            >
              Add a photo
            </Button>
          )}
          {photo ? null : (
            <Button variant='tertiary' className='w-full' disabled={busy} onPress={goOn}>
              Not now
            </Button>
          )}
        </View>
      }
    >
      <PhotoCircle photo={photo} size={132} />
      <View className='gap-2.5'>
        <Text
          accessibilityRole='header'
          className='font-title text-foreground text-center text-[30px] leading-[35px]'
        >
          Add your photo
        </Text>
        <Text className='text-muted-foreground text-center font-sans text-base leading-6'>
          Your people see it on your pin instead of Pip, so they know it&apos;s you. Only your circles see it, and you can
          change it in <Text className='font-sans-bold'>Your account</Text>.
        </Text>
      </View>
    </Screen>
  );
}
