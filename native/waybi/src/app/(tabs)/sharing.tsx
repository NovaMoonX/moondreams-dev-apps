import { Button, Screen } from '@moondreams/native-ui';
import { getApp } from '@react-native-firebase/app';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { DebugBlock } from '@/debug/DebugBlock';
import { USE_FIREBASE_EMULATORS } from '@/lib/firebase/emulators';
import { LookChoices } from '@/look/LookChoices';
import { LookingAtYou } from '@/look/LookingAtYou';
import { watchSiteVersion } from '@/lib/firebase/siteVersion';
import { PermissionNudges } from '@/permissions/PermissionNudges';
import { RequiredBanner } from '@/permissions/RequiredBanner';

type SiteVersion =
  | { kind: 'reading' }
  | { kind: 'read'; version: string | null }
  | { kind: 'failed'; message: string };

// Who sees you: your circles (each with what it sees of you, invites and leaving) and your account, with the canvas
// board's title and line, until the full Sharing tab (#1720) lands. Debug users also get the tracking test, and
// development builds the component screens, with who is signed in, the Firebase project and the site's version.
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
      <View className='mt-4 gap-2'>
        <RequiredBanner />
        <PermissionNudges />
      </View>
      <LookingAtYou me={user?.uid ?? null} className='mt-6' />
      <LookChoices me={user?.uid ?? null} className='mt-6' />
      <View className='mt-8 gap-2'>
        <Button size='full' onPress={() => router.push('/circles')}>
          Your circles
        </Button>
        <Button size='full' variant='outline' onPress={() => router.push('/account')}>
          Your account
        </Button>
        <Button size='full' variant='outline' testID='open-alerts-about-you' onPress={() => router.push('/alerts')}>
          Alerts about you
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

      <View className='mt-6 pb-6'>
        <DebugBlock title='This build'>
          <Button size='sm' variant='secondary' className='self-start' onPress={() => router.push('/tracking')}>
            Tracking test
          </Button>
          <Text className='font-sans text-muted-foreground text-sm'>
          {`Firebase: ${getApp().options.projectId ?? 'unknown project'}${USE_FIREBASE_EMULATORS ? ' (local emulators)' : ''}`}
        </Text>
        <Text className='font-sans text-muted-foreground text-sm'>{versionLine}</Text>
        <Text className='font-sans text-muted-foreground text-sm'>{`Signed in as ${user?.displayName ?? user?.email ?? 'you'}`}</Text>
        </DebugBlock>
      </View>
    </Screen>
  );
}
