import { Button, Screen } from '@moondreams/native-ui';
import { getApp } from '@react-native-firebase/app';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { USE_FIREBASE_EMULATORS } from '@/lib/firebase/emulators';
import { watchSiteVersion } from '@/lib/firebase/siteVersion';
import type { PresenceStatus } from '@shared/presence';

// Sign-in arrives in #1530; until then the app reads only what anyone may read.
const SIGNED_OUT: PresenceStatus = { state: 'offline', currentLocation: null, lastChanges: null };

type SiteVersion = { kind: 'reading' } | { kind: 'read'; version: string | null } | { kind: 'failed'; message: string };

// The first screen: proves the app builds, reaches packages/shared and packages/native-ui, and talks to Firebase.
export default function Home() {
  const [siteVersion, setSiteVersion] = useState<SiteVersion>({ kind: 'reading' });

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
      // Development builds only: the shared pieces and the keyboard check, until real screens use them (#1530).
      footer={
        __DEV__ ? (
          <View className='gap-2'>
            <Button size='full' onPress={() => router.push('/dev/components')}>
              See the components
            </Button>
            <Button size='full' variant='tertiary' onPress={() => router.push('/dev/keyboard')}>
              Keyboard check
            </Button>
          </View>
        ) : undefined
      }
    >
      <Text className='font-title text-primary mb-2 text-4xl'>waybi</Text>
      <Text className='font-sans text-muted-foreground text-base'>
        {`Firebase: ${getApp().options.projectId ?? 'unknown project'}${USE_FIREBASE_EMULATORS ? ' (local emulators)' : ''}`}
      </Text>
      <Text className='font-sans text-muted-foreground text-base'>{versionLine}</Text>
      <Text className='font-sans text-muted-foreground text-base'>
        {SIGNED_OUT.state === 'offline' ? 'Not signed in yet' : 'Signed in'}
      </Text>
    </Screen>
  );
}
