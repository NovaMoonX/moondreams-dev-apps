import { getApp } from '@react-native-firebase/app';
import { doc, getDocFromServer, getFirestore, onSnapshot } from '@react-native-firebase/firestore';
import * as Application from 'expo-application';
import { useSyncExternalStore } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { EMULATOR_PORTS, FIREBASE_EMULATOR_HOST, USE_FIREBASE_EMULATORS } from '@/lib/firebase/emulators';

import { playUpdate } from '../../modules/waybi-updates';
import { firstAnswer, gateUrl, readGatePlainly } from './gateRead';
import { createGateStore } from './gateStore';
import { type GateDoc, isOlder, requiredVersion } from './required';

export { isOlder };

// The version gate: the lowest version each platform may run, written to `appConfig/waybi` by the release
// workflows once a store build is approved (#1529). The same fields as Angelia's `appConfig/mobile`.

export type Store = { name: string; urls: string[] };

export type Gate =
  { updateRequired: false; covered: boolean } | { updateRequired: true; installed: string; minimum: string; store: Store };

const PACKAGE = 'dev.moondreams.waybi';

/**
 * Where this platform's update is, best link first. Android starts with the https page, which Play's app claims and
 * other stores don't. Waybi is a private beta, so iOS opens TestFlight (its App Store page if it isn't installed). A
 * store link in the gate, once there is a public listing, replaces both.
 */
export function storeFor(os: string, override: string | null): Store {
  const builtIn: Store =
    os === 'ios'
      ? { name: 'TestFlight', urls: ['itms-beta://', 'https://apps.apple.com/app/testflight/id899247664'] }
      : {
          name: 'Google Play',
          urls: [`https://play.google.com/store/apps/details?id=${PACKAGE}`, `market://details?id=${PACKAGE}`],
        };
  // The release writes the same links it builds in (TestFlight until the App Store), so only a different one is news;
  // the built-in links stay behind it in case the phone can't open it.
  if (!override || builtIn.urls.includes(override)) return builtIn;
  const name = override.startsWith('itms-beta:') ? 'TestFlight' : os === 'ios' ? 'the App Store' : 'Google Play';
  return { name, urls: [override, ...builtIn.urls] };
}

/** Opens the first of the links the phone can open; throws the last refusal when none opens. */
export async function openStore(urls: string[]): Promise<void> {
  const [first, ...rest] = urls;
  if (!first) throw new Error('No store link to open.');
  try {
    await Linking.openURL(first);
  } catch (error) {
    if (rest.length === 0) throw error;
    await openStore(rest);
  }
}

const gateDoc = () => doc(getFirestore(getApp()), 'appConfig', 'waybi');
const FIRESTORE_HOST = USE_FIREBASE_EMULATORS
  ? `http://${FIREBASE_EMULATOR_HOST}:${EMULATOR_PORTS.firestore}`
  : 'https://firestore.googleapis.com';

// A plain request beside Firebase's own reader, which takes longer to start (./gateRead.ts).
const readServer = () =>
  firstAnswer<GateDoc>([
    readGatePlainly(gateUrl(FIRESTORE_HOST, getApp().options.projectId ?? ''), fetch),
    getDocFromServer(gateDoc()).then((snapshot) => (snapshot.data() ?? {}) as GateDoc),
  ]);

// One copy for the whole app, so a screen drawn again after Android closed the last one still knows the answer.
const installed = Application.nativeApplicationVersion;
const store = createGateStore({
  required: installed ? (data) => requiredVersion(Platform.OS, installed, data, playUpdate) : null,
  readServer,
  watch: (onData, onError) => {
    onSnapshot(
      gateDoc(),
      (snapshot) => onData((snapshot.data() ?? {}) as GateDoc, snapshot.metadata.fromCache),
      onError,
    );
  },
  // Offline, or no read rule yet: kept for the log.
  onError: (error) => console.warn('Version gate unreadable', error),
  // Read by scripts/ciOpenTime.sh: keep its words the same there.
  onOpening: ({ readyMs, liftedMs, addedMs, why }) =>
    console.log(`[opening] ready ${readyMs} ms, open ${liftedMs} ms, added ${addedMs} ms, ${why}`),
});

/** Once, as Waybi's code starts and before anything draws: asks which version is needed, and again on coming back. */
export function startVersionGate(): void {
  store.start();
  AppState.addEventListener('change', (state) => {
    if (state === 'active') store.opened();
    else if (state === 'background') store.left();
  });
}

/** The splash is gone and the app has something to show. */
export function appReady(): void {
  store.ready();
}

/**
 * Whether this install must update before it can be used, and whether Pip still covers the app while the server is
 * asked (./gateStore.ts). An unreadable or missing gate never blocks: the app opens, and the next read decides.
 */
export function useVersionGate(): Gate {
  const { minimum, data, covered } = useSyncExternalStore(store.subscribe, store.get);
  if (minimum === null || !installed) return { updateRequired: false, covered };
  const override = (Platform.OS === 'ios' ? data.iosStoreUrl : data.androidStoreUrl) ?? null;
  return { updateRequired: true, installed, minimum, store: storeFor(Platform.OS, override) };
}
