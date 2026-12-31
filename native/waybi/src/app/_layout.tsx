import '../../global.css';

// Each weight from its own path: the packages' index would bundle all 21 font files into every build and update.
import { Fredoka_600SemiBold } from '@expo-google-fonts/fredoka/600SemiBold';
import { Nunito_400Regular } from '@expo-google-fonts/nunito/400Regular';
import { Nunito_600SemiBold } from '@expo-google-fonts/nunito/600SemiBold';
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold';
import { Nunito_800ExtraBold } from '@expo-google-fonts/nunito/800ExtraBold';
import { NativeUIProvider } from '@moondreams/native-ui';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { useCSSVariable } from 'uniwind';

import { useAccountGone } from '@/account/useAccountGone';
import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import { RemovedFromCircle } from '@/circles/RemovedFromCircle';
import { DebugDetailsProvider } from '@/debug/DebugDetails';
import { logLoad } from '@/debug/loadTime';
import { logRouterMoves, useRouteLog } from '@/debug/navLog';
import { useRememberTimeZone } from '@/history/timeZone';
import { useLiveDriver } from '@/live/useLiveDriver';
import { startAppCheck } from '@/lib/firebase/appCheck';
import { useAfterSignIn } from '@/onboarding/afterSignIn';
import { useDeviceToken } from '@/lib/notifications/deviceToken';
import { markIntroSeen, useIntroSeen } from '@/onboarding/introSeen';
import { startRoute } from '@/onboarding/startRoute';
import { PermissionWatch } from '@/permissions/PermissionWatch';
import { UpdateRequired } from '@/versionGate/UpdateRequired';
import { OpeningCover } from '@/versionGate/OpeningCover';
import {
  appReady,
  startVersionGate,
  useVersionGate,
} from '@/versionGate/versionGate';
import { useKeepPhotoInCircles } from '@/data/photos';
import { useWaitingChoices } from '@/data/useWaitingChoices';
import { useWatchPlaces } from '@/places/useWatchPlaces';
import { useReportOutbox } from '@/reports/outbox';
import { ShakeToReport } from '@/reports/ShakeToReport';
import { reportsAreClosed } from '@/reports/useOpenReport';
import { useReportNews } from '@/reports/useReportNews';
import { useRulesStep } from '@/rules/rulesOk';
import { usePowerSaveNotice } from '@/tracking/usePowerSaveNotice';
import { useTravelSign } from '@/tracking/useTravelSign';
import { useResumeOnOpen } from '@/tracking/useResumeOnOpen';

// Pip's splash stays up until the fonts are in and any earlier sign-in is restored, so no screen draws in the
// system font or flashes the sign-in screen first.
SplashScreen.preventAutoHideAsync();
startAppCheck();
// Asked now, so the answer is usually in before the first screen: an old version never shows its map first.
startVersionGate();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Fredoka_600SemiBold,
    Nunito_400Regular,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
  });
  useEffect(() => {
    if (fontError)
      console.error(
        'Waybi fonts failed to load; showing the system font',
        fontError,
      );
  }, [fontError]);

  if (!fontsLoaded && fontError === null) return null;
  return (
    <NativeUIProvider>
      <AuthProvider>
        <DebugDetailsProvider>
          <StatusBar style='auto' />
          <OpeningCover>
            <Routes />
            <PermissionWatch />
            <RemovedFromCircle />
            <ShakeToReport />
          </OpeningCover>
        </DebugDetailsProvider>
      </AuthProvider>
    </NativeUIProvider>
  );
}

// Signed out, only the sign-in screens are reachable, with the welcome intro in front of them until this phone has
// been through it once; signed in, the rules until they're agreed to, then everything but these. An install older than the version gate sees only the update
// screen.
// Development builds only: which way a lost first tap went (src/debug/navLog.ts).
logRouterMoves();

function Routes() {
  const { user, checking } = useAuth();
  useRouteLog();
  // Live sending follows the person's own sharing wherever they are in the app, not only on the map.
  useLiveDriver(user?.uid ?? null);
  // Level changes and breaks made with no signal go up once there's one, even after Waybi was closed (#1832).
  useWaitingChoices(user?.uid ?? null);
  // The places the phone watches for arriving and leaving (#1605).
  useWatchPlaces(user?.uid ?? null);
  const introSeen = useIntroSeen();
  const gate = useVersionGate();
  const background = String(useCSSVariable('--color-background') ?? '');
  // The rules come before anything else (src/app/rules.tsx). While it isn't known whether someone agreed, the splash
  // stays up on a cold start, and a sign-in in the app keeps its own screen: nothing flashes by on the way.
  const rules = useRulesStep(user?.uid ?? null);
  const [hasOpened, setHasOpened] = useState(false);
  const signedIn = user !== null && rules !== 'checking';
  const agreed = rules === 'agreed';
  const ready =
    !checking && introSeen !== null && (user === null || signedIn || hasOpened);
  if (ready && !hasOpened) setHasOpened(true);
  const isIn = ready && signedIn && agreed;
  // A deleted account signs out here, wherever the person is in the app.
  useAccountGone();
  // Signed in with no circle yet, Home moves on to start-or-join (or to an invite link that came before sign-in).
  useAfterSignIn(isIn && !gate.updateRequired);
  useDeviceToken(user?.uid ?? null);
  useRememberTimeZone(user?.uid ?? null);
  useResumeOnOpen(user != null);
  // When power saving pauses sharing, the phone notifies quietly, but only while the person shares (Dec 29).
  usePowerSaveNotice(user?.uid ?? null);
  useTravelSign(user?.uid ?? null);
  // Your photo, copied into each circle you join or make (src/data/photos.ts).
  useKeepPhotoInCircles(user?.uid ?? null);
  // Problem reports waiting on the phone go out once there's a signal, and a tap on their news opens the report.
  useReportOutbox(user?.uid ?? null);
  useReportNews(isIn && !gate.updateRequired);
  useEffect(
    () => reportsAreClosed.set(gate.updateRequired || !agreed),
    [gate.updateRequired, agreed],
  );

  useEffect(() => {
    if (!ready) return;
    SplashScreen.hideAsync();
    appReady();
  }, [ready]);

  // Someone with an account already knows what Waybi is: after signing out they land on sign-in.
  useEffect(() => {
    if (user !== null && introSeen === false) markIntroSeen();
  }, [user, introSeen]);

  if (!ready) return null;
  if (gate.updateRequired) {
    return (
      <UpdateRequired
        installed={gate.installed}
        minimum={gate.minimum}
        store={gate.store}
      />
    );
  }
  // Every guard names where a blocked screen goes. Without one, Expo Router falls back to the shortest route name
  // (sign-in beat welcome), not the first screen written here, so a fresh install skipped the intro. Every group goes
  // to `start`, so signing in and out always lands where startRoute says: a screen that draws something, never one
  // that only redirects (signing back in by phone on iOS once showed a blank screen, #1653).
  const start = startRoute({ signedIn, agreed, introSeen: introSeen === true });
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: background },
      }}
      // Development builds only: how long each screen took to show after the move that asked for it (src/debug/loadTime.ts).
      screenListeners={({ route }) => ({ focus: () => logLoad(route.name) })}
    >
      <Stack.Protected guard={signedIn && !agreed} redirectTo={start}>
        <Stack.Screen name='rules' />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && agreed} redirectTo={start}>
        <Stack.Screen name='index' />
        <Stack.Screen name='(tabs)' />
        <Stack.Screen name='account' />
        <Stack.Screen name='whats-new' />
        <Stack.Screen name='add-phone' />
        <Stack.Screen name='blocked' />
        <Stack.Screen name='onboarding/start-or-join' />
        <Stack.Screen name='onboarding/start' />
        <Stack.Screen name='onboarding/join' />
        <Stack.Screen name='onboarding/ready' />
        <Stack.Screen name='onboarding/photo' />
        <Stack.Screen name='circles/[cid]' />
        <Stack.Screen name='circles/[cid]/sees' />
        <Stack.Screen name='places/add' />
        {/* Leaving these asks Keep editing or Discard, so the iPhone's edge swipe can't skip the question. */}
        <Stack.Screen name='places/edit' options={{ gestureEnabled: false }} />
        <Stack.Screen
          name='places/circles'
          options={{ gestureEnabled: false }}
        />
        <Stack.Screen
          name='places/from-spot'
          options={{ gestureEnabled: false }}
        />
        <Stack.Screen name='places/yours' />
        <Stack.Screen name='places/[key]' />
        <Stack.Screen name='alerts/index' />
        <Stack.Screen name='alerts/[uid]' />
        <Stack.Screen name='check-in/[uid]' />
        <Stack.Screen name='report/index' />
        <Stack.Screen name='report/sent' />
        <Stack.Screen name='report/person' />
        <Stack.Screen name='report/person-sent' />
        <Stack.Screen name='report/thanks' />
        <Stack.Screen name='reports/index' />
        <Stack.Screen name='reports/[number]' />
        <Stack.Screen name='day/[uid]' />
        <Stack.Screen name='day-ask/[uid]' />
        <Stack.Screen name='share-day' />
        <Stack.Screen name='history-map' />
        <Stack.Screen name='tracking' />
        <Stack.Screen name='location-ask' />
        <Stack.Screen name='location-needed' />
        <Stack.Screen name='notify-ask' />
        <Stack.Screen name='dev/components' />
        <Stack.Screen name='dev/keyboard' />
        <Stack.Screen name='dev/visits' />
        <Stack.Screen name='dev/theme' />
        <Stack.Screen name='dev/look' />
        <Stack.Screen name='dev/opening' />
        <Stack.Screen name='dev/gap' />
        <Stack.Screen name='dev/stay' />
      </Stack.Protected>
      {/* Open before the rules are agreed to as well: nobody has to say yes to them to delete their account. */}
      <Stack.Protected guard={signedIn} redirectTo={start}>
        <Stack.Screen name='delete-account' />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn} redirectTo={start}>
        {/* Once the intro is seen (Skip, the last page or "I already have an account"), the welcome gives way to
            sign-in in the same render. */}
        <Stack.Protected guard={!introSeen} redirectTo='sign-in'>
          <Stack.Screen name='welcome' />
        </Stack.Protected>
        <Stack.Screen name='sign-in' />
        <Stack.Screen name='sign-in-phone' />
      </Stack.Protected>
    </Stack>
  );
}
