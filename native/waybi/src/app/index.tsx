import {
  Button,
  Screen,
} from '@moondreams/native-ui';
import { getApp } from '@react-native-firebase/app';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import {
  PendingDeletionCard,
  usePendingDeletion,
} from '@/account/PendingDeletion';
import { USE_FIREBASE_EMULATORS } from '@/lib/firebase/emulators';
import { watchSiteVersion } from '@/lib/firebase/siteVersion';
import { useAuth } from '@/auth/AuthProvider';

type SiteVersion =
  | { kind: 'reading' }
  | { kind: 'read'; version: string | null }
  | { kind: 'failed'; message: string };

// The first screen after sign-in, until the map arrives: who is signed in, the Firebase project and the site's
// version, which prove the build reaches packages/ and Firebase.
export default function Home() {
  const { user } = useAuth();
  // Someone who signs back in during the 14 days sees the day and Cancel deletion first.
  const { pending } = usePendingDeletion(user?.uid ?? null);
  const [siteVersion, setSiteVersion] = useState<SiteVersion>({
    kind: 'reading',
  });

  useEffect(
    () =>
      watchSiteVersion(
        (version) => setSiteVersion({ kind: 'read', version }),
        (error) => setSiteVersion({ kind: 'failed', message: error.message }),
      ),
    [],
  );

  const versionLine =
    siteVersion.kind === 'reading'
      ? 'Reading the site version…'
      : siteVersion.kind === 'failed'
        ? `Couldn't read the site version: ${siteVersion.message}`
        : `Site version ${siteVersion.version ?? 'not published yet'}`;

  return (
    <Screen
      scroll={false}
      className='justify-center gap-2'
      // Your account for everyone; the shared pieces and the keyboard check in development builds only.
      footer={
        <View className='gap-2'>
          {/* In every build for now: the tracking prototype's battery runs use a preview build (#1595). */}
          <Button
            size='full'
            variant='secondary'
            onPress={() => router.push('/tracking')}
          >
            Tracking test
          </Button>
          {__DEV__ ? (
            <>
              <Button
                size='full'
                onPress={() => router.push('/dev/components')}
              >
                See the components
              </Button>
              <Button
                size='full'
                variant='tertiary'
                onPress={() => router.push('/dev/keyboard')}
              >
                Keyboard check
              </Button>
            </>
          ) : null}
          <Button size='full' variant='outline' onPress={() => router.push('/account')}>
            Your account
          </Button>
        </View>
      }
    >
      {pending ? (
        <View className='mb-4'>
          <PendingDeletionCard pending={pending} />
        </View>
      ) : null}
      <Text className='font-title text-primary mb-2 text-4xl'>waybi</Text>
      <Text className='text-muted-foreground font-sans text-base'>
        {`Firebase: ${getApp().options.projectId ?? 'unknown project'}${USE_FIREBASE_EMULATORS ? ' (local emulators)' : ''}`}
      </Text>
      <Text className='text-muted-foreground font-sans text-base'>
        {versionLine}
      </Text>
      <Text className='text-muted-foreground font-sans text-base'>{`Signed in as ${user?.displayName ?? user?.email ?? 'you'}`}</Text>
    </Screen>
  );
}
