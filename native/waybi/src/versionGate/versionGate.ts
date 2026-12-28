import { getApp } from '@react-native-firebase/app';
import { doc, getFirestore, onSnapshot } from '@react-native-firebase/firestore';
import * as Application from 'expo-application';
import { useEffect, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { playUpdate } from '../../modules/waybi-updates';
import { type GateDoc, isOlder, requiredVersion } from './required';

export { isOlder };

// The version gate: the lowest version each platform may run, written to `appConfig/waybi` by the release
// workflows once a store build is approved (#1529). The same fields as Angelia's `appConfig/mobile`.

export type Store = { name: string; urls: string[] };

export type Gate =
  { updateRequired: false } | { updateRequired: true; installed: string; minimum: string; store: Store };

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

/**
 * Whether this install must update before it can be used. An unreadable or missing gate never blocks: the app
 * opens, and the next read decides. With a version waiting on Google Play, Play is asked again each time Waybi comes
 * back to the front, since its answer changes without the gate changing.
 */
export function useVersionGate(): Gate {
  const [gate, setGate] = useState<Gate>({ updateRequired: false });
  useEffect(() => {
    const installed = Application.nativeApplicationVersion;
    if (!installed) return;
    let latest: GateDoc = {};
    let check = 0;
    const decide = () => {
      const data = latest;
      const mine = (check += 1);
      void requiredVersion(Platform.OS, installed, data, playUpdate).then((minimum) => {
        if (mine !== check) return;
        const override = (Platform.OS === 'ios' ? data.iosStoreUrl : data.androidStoreUrl) ?? null;
        setGate(
          minimum
            ? { updateRequired: true, installed, minimum, store: storeFor(Platform.OS, override) }
            : { updateRequired: false },
        );
      });
    };
    const unsubscribe = onSnapshot(
      doc(getFirestore(getApp()), 'appConfig', 'waybi'),
      (snapshot) => {
        latest = (snapshot.data() ?? {}) as GateDoc;
        decide();
      },
      (error) => {
        // Unreadable (offline, or no read rule yet): the app opens, and the error is kept for the log.
        console.error('Version gate unreadable', error);
        check += 1;
        setGate({ updateRequired: false });
      },
    );
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active' && latest.androidPlayVersion) decide();
    });
    return () => {
      unsubscribe();
      foreground.remove();
    };
  }, []);
  return gate;
}
