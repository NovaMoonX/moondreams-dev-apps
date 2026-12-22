import { Button, Screen } from '@moondreams/native-ui';
import { getApp } from '@react-native-firebase/app';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { USE_FIREBASE_EMULATORS } from '@/lib/firebase/emulators';
import { watchSiteVersion } from '@/lib/firebase/siteVersion';

type SiteVersion =
  | { kind: 'reading' }
  | { kind: 'read'; version: string | null }
  | { kind: 'failed'; message: string };

// A placeholder until the Sharing tab arrives (who sees you, sharing for a while), with the canvas board's title and
// line. Until then it is also where Your account, the tracking test and the development screens are reached, with
// who is signed in, the Firebase project and the site's version, which prove the build reaches Firebase.
export default function Sharing() {
  const { user } = useAuth();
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
    <Screen inTabs className='gap-2 pt-6'>
      <Text className='font-title text-foreground text-3xl'>Sharing</Text>
      <Text className='font-sans text-muted-foreground text-base'>The map shows who you see. This is who sees you.</Text>
      <Text className='font-sans text-foreground mt-4 text-base'>
        Coming soon: each of your circles and what it sees of you, like{' '}
        <Text className='font-sans-bold'>On the map</Text> or <Text className='font-sans-bold'>Arrive & leave</Text>,
        and a way to share with one person for a while.
      </Text>

      <View className='mt-8 gap-2'>
        <Button size='full' variant='outline' onPress={() => router.push('/account')}>
          Your account
        </Button>
        <Button size='full' variant='outline' testID='open-alerts-about-you' onPress={() => router.push('/alerts')}>
          Alerts about you
        </Button>
        {/* In every build for now: the tracking prototype's battery runs use a preview build (#1595). */}
        <Button size='full' variant='secondary' onPress={() => router.push('/tracking')}>
          Tracking test
        </Button>
        {__DEV__ ? (
          <>
            <Button size='full' onPress={() => router.push('/dev/components')}>
              See the components
            </Button>
            <Button size='full' variant='tertiary' onPress={() => router.push('/dev/keyboard')}>
              Keyboard check
            </Button>
          </>
        ) : null}
      </View>

      <View className='mt-6 gap-1 pb-6'>
        <Text className='font-sans text-muted-foreground text-sm'>
          {`Firebase: ${getApp().options.projectId ?? 'unknown project'}${USE_FIREBASE_EMULATORS ? ' (local emulators)' : ''}`}
        </Text>
        <Text className='font-sans text-muted-foreground text-sm'>{versionLine}</Text>
        <Text className='font-sans text-muted-foreground text-sm'>{`Signed in as ${user?.displayName ?? user?.email ?? 'you'}`}</Text>
      </View>
    </Screen>
  );
}
