import { Button, cn } from '@moondreams/native-ui';
import { router, usePathname } from 'expo-router';
import { Linking, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { Copy } from '@/circles/parts';
import {
  type Missing,
  type PermissionState,
  requiredMissing,
  usePermissions,
} from '@/lib/permissions';

import { setWatchMode, useWatchOnly } from './watchOnly';

// What Waybi needs to work and the person skipped or turned down (owner, Dec 23: anything the app needs that is
// skipped up front is flagged later where it matters). Location is required, so the line sits on the main surface of
// the map and the Sharing tab, says what doesn't work without it, and opens the screen that fixes it in one tap. It
// can't be closed: nothing is shared until it is fixed. Someone who chose to only watch gets a calm note instead. Encouraged permissions get PermissionNudges instead, which
// can be put away. A watcher who starts sharing and doesn't give Waybi their location gets the warning.

const LINES: Record<Missing, string> = {
  location:
    "Waybi can't use your location, so your circles don't see you or hear when you come and go.",
  'phone-location':
    "Location is off for your whole phone, so your circles don't see you.",
  precise:
    'Waybi has only a rough area for you, so your circles see you somewhere across town.',
  always:
    'Waybi sees where you are only while it is open, so your circles lose you when you put your phone away.',
};

/** Which banner shows now, if any: the map shows the encouraged lines only when none does. */
export function useRequiredBanner(preview?: PermissionState): 'watching' | 'restricted' | 'missing' | null {
  const read = usePermissions();
  const state = preview ?? read;
  const { user } = useAuth();
  const watching = useWatchOnly(user?.uid ?? null) && !preview;
  const missing = state ? requiredMissing(state) : null;
  if (watching) return 'watching';
  if (!missing && state?.backgroundRestricted) return 'restricted';
  return missing ? 'missing' : null;
}

/**
 * `preview` draws the banner for a made-up state (the dev components screen's pictures), never the phone's own.
 * `short` is the map's: the same banner in fewer words, so at larger text a person still shows under it in the people
 * sheet; the Sharing tab keeps the full reason.
 */
export function RequiredBanner({
  className,
  preview,
  short = false,
}: {
  className?: string;
  preview?: PermissionState;
  short?: boolean;
}) {
  const read = usePermissions();
  const state = preview ?? read;
  const pathname = usePathname();
  const { user } = useAuth();
  const watching = useWatchOnly(user?.uid ?? null) && !preview;
  const missing = state ? requiredMissing(state) : null;
  // Only watching is a choice, not a problem: a calm note with a way to start, in place of the warning. It speaks of
  // their circles only: someone they share with one to one still sees them, and Sharing lists that person as Live.
  if (watching)
    return (
      <View
        testID='watch-only-note'
        className={cn('bg-muted gap-2 rounded-[18px] px-4 py-3', className)}
      >
        <Text className='font-sans-extrabold text-foreground text-base'>
          {"You're hidden from your circles"}
        </Text>
        <Text className='text-muted-foreground font-sans text-sm leading-5'>
          You still see them.
        </Text>
        <Button
          testID='watch-only-start'
          size='sm'
          variant='outline'
          className='self-start'
          onPress={() =>
            void setWatchMode('started').then(() =>
              router.push({
                pathname: '/location-ask',
                params: { next: pathname },
              }),
            )
          }
        >
          Start sharing
        </Button>
      </View>
    );
  if (!missing && state?.backgroundRestricted)
    return (
      // Live and the spot need the tracking service to keep running, so this is flagged as strongly as location.
      <View testID='restricted-banner' className={cn('bg-secondary gap-2 rounded-[18px] px-4 py-3', className)}>
        <Text className='font-sans-extrabold text-secondary-foreground text-base'>
          {'Android can pause Waybi'}
        </Text>
        <Text className='text-secondary-foreground font-sans text-sm leading-5'>
          {short ? (
            'Your circles can lose you when your phone is put away.'
          ) : (
            <Copy bold='text-secondary-foreground' text="Waybi's battery setting is Restricted, so Android can stop it when your phone is put away, and your circles lose you, Live too. In **Battery**, pick **Optimized** or **Unrestricted**." />
          )}
        </Text>
        <Button
          testID='restricted-banner-fix'
          size='sm'
          className='self-start'
          onPress={() => void Linking.openSettings()}
        >
          Open settings
        </Button>
      </View>
    );
  if (!missing) return null;
  return (
    <View
      testID='required-banner'
      className={cn('bg-secondary gap-2 rounded-[18px] px-4 py-3', className)}
    >
      <Text className='font-sans-extrabold text-secondary-foreground text-base'>
        {"Your circles can't see you"}
      </Text>
      <Text className='text-secondary-foreground font-sans text-sm leading-5'>
        {LINES[missing]}
      </Text>
      <Button
        testID='required-banner-fix'
        size='sm'
        className='self-start'
        onPress={() =>
          router.push({
            pathname: '/location-needed',
            params: { next: pathname },
          })
        }
      >
        Fix it
      </Button>
    </View>
  );
}
