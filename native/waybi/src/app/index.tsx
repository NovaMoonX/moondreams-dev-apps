import { Button, Screen, useActionModal, useToast } from '@moondreams/native-ui';
import { getApp } from '@react-native-firebase/app';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { USE_FIREBASE_EMULATORS } from '@/lib/firebase/emulators';
import { watchSiteVersion } from '@/lib/firebase/siteVersion';
import { useAuth } from '@/auth/AuthProvider';
import { signOut } from '@/auth/signIn';

type SiteVersion = { kind: 'reading' } | { kind: 'read'; version: string | null } | { kind: 'failed'; message: string };

// The first screen after sign-in, until the map arrives: who is signed in, the Firebase project and the site's
// version, which prove the build reaches packages/ and Firebase.
export default function Home() {
  const { user } = useAuth();
  const { confirm } = useActionModal();
  const { addToast } = useToast();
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
      // Sign out for everyone; the shared pieces and the keyboard check in development builds only.
      footer={
        <View className='gap-2'>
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
          <Button
            size='full'
            variant='outline'
            onPress={async () => {
              if (!(await confirm({ title: 'Sign out?', message: 'You can sign in again with Apple or Google.', confirmText: 'Sign out' }))) return;
              await signOut().catch((error) => {
                console.error('Sign out failed', error);
                addToast({ title: "Couldn't sign out. Try again.", type: 'error' });
              });
            }}
          >
            Sign out
          </Button>
        </View>
      }
    >
      <Text className='font-title text-primary mb-2 text-4xl'>waybi</Text>
      <Text className='font-sans text-muted-foreground text-base'>
        {`Firebase: ${getApp().options.projectId ?? 'unknown project'}${USE_FIREBASE_EMULATORS ? ' (local emulators)' : ''}`}
      </Text>
      <Text className='font-sans text-muted-foreground text-base'>{versionLine}</Text>
      <Text className='font-sans text-muted-foreground text-base'>{`Signed in as ${user?.displayName ?? user?.email ?? 'you'}`}</Text>
    </Screen>
  );
}
