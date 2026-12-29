import { cn } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { PersonPicture } from '@/components/PersonPicture';
import { YouTag } from '@/components/YouTag';
import { memberName } from '@/data/circles';
import { useMyPhoto } from '@/data/photos';

/**
 * Your own picture, in the top right corner of every tab: the way to **Your account** (owner, Dec 28: "I don't think a
 * user would think that's where the account settings live", of the button it replaces on Sharing). It carries the same
 * "You" tag as your pin, since without a photo it is an initial like anyone's.
 */
export function AccountButton({ className }: { className?: string }) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const { photo } = useMyPhoto(uid);
  if (!user) return null;
  return (
    <Pressable
      testID='open-account'
      accessibilityRole='button'
      accessibilityLabel='Your account'
      onPress={() => router.push('/account')}
      // The tag hangs 8 below the picture, inside the button, so a tap on it counts and nothing sits under it.
      className={cn('h-[52px] w-11 shrink-0 items-center active:opacity-80', className)}
    >
      <View className='bg-popover border-border size-11 items-center justify-center rounded-full border'>
        <PersonPicture uid={user.uid} name={memberName(user)} photo={photo} size={38} />
      </View>
      <View className='border-background absolute bottom-0 rounded-full border-2'>
        <YouTag />
      </View>
    </Pressable>
  );
}
