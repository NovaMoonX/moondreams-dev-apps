import { getApp } from '@react-native-firebase/app';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { USE_FIREBASE_EMULATORS } from '@/lib/firebase/emulators';
import { watchSiteVersion } from '@/lib/firebase/siteVersion';
import type { PresenceStatus } from '@shared/presence';

// Sign-in arrives in #1530; until then the app reads only what anyone may read.
const SIGNED_OUT: PresenceStatus = { state: 'offline', currentLocation: null, lastChanges: null };

type SiteVersion = { kind: 'reading' } | { kind: 'read'; version: string | null } | { kind: 'failed'; message: string };

// The first screen: proves the app builds, reaches packages/shared and talks to Firebase. The shared Screen
// component (packages/native-ui, #1531) takes over the safe-area handling here once it exists.
export default function Home() {
  const isDark = useColorScheme() === 'dark';
  const colors = isDark ? DARK : LIGHT;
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
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.body}>
        <Text style={[styles.title, { color: colors.foreground }]}>Waybi</Text>
        <Text style={[styles.line, { color: colors.muted }]}>
          {`Firebase: ${getApp().options.projectId ?? 'unknown project'}${USE_FIREBASE_EMULATORS ? ' (local emulators)' : ''}`}
        </Text>
        <Text style={[styles.line, { color: colors.muted }]}>{versionLine}</Text>
        <Text style={[styles.line, { color: colors.muted }]}>
          {SIGNED_OUT.state === 'offline' ? 'Not signed in yet' : 'Signed in'}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const LIGHT = { background: '#ffffff', foreground: '#18181b', muted: '#52525b' };
const DARK = { background: '#09090b', foreground: '#fafafa', muted: '#a1a1aa' };

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, gap: 8 },
  title: { fontSize: 34, fontWeight: '700', marginBottom: 8 },
  line: { fontSize: 16, lineHeight: 22 },
});
