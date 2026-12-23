import { Button, cn } from '@moondreams/native-ui';
import { router, usePathname } from 'expo-router';
import { Text, View } from 'react-native';

import { type Missing, requiredMissing, usePermissions } from '@/lib/permissions';

// What Waybi needs to work and the person skipped or turned down (owner, Dec 23: anything the app needs that is
// skipped up front is flagged later where it matters). Location is required, so the line sits on the main surface of
// the map and the Sharing tab, says what doesn't work without it, and opens the screen that fixes it in one tap. It
// can't be closed: nothing is shared until it is fixed. Encouraged permissions get PermissionNudges instead, which
// can be put away.

const LINES: Record<Missing, string> = {
  location: "Waybi can't use your location, so your circles don't see you or hear when you come and go.",
  'phone-location': "Location is off for your whole phone, so your circles don't see you.",
  precise: 'Waybi has only a rough area for you, so your circles see you somewhere across town.',
  always: 'Waybi sees where you are only while it is open, so your circles lose you when you put your phone away.',
};

export function RequiredBanner({ className }: { className?: string }) {
  const state = usePermissions();
  const pathname = usePathname();
  const missing = state ? requiredMissing(state) : null;
  if (!missing) return null;
  return (
    <View testID='required-banner' className={cn('bg-secondary gap-2 rounded-[18px] px-4 py-3', className)}>
      <Text className='font-sans-extrabold text-secondary-foreground text-base'>{"Your circles can't see you"}</Text>
      <Text className='text-secondary-foreground font-sans text-sm leading-5'>{LINES[missing]}</Text>
      <Button
        testID='required-banner-fix'
        size='sm'
        className='self-start'
        onPress={() => router.push({ pathname: '/location-needed', params: { next: pathname } })}
      >
        Fix it
      </Button>
    </View>
  );
}
