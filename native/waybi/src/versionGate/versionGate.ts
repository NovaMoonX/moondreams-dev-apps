import { getApp } from '@react-native-firebase/app';
import { doc, getFirestore, onSnapshot } from '@react-native-firebase/firestore';
import * as Application from 'expo-application';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { storeLinkFor } from './storeLink';

// The version gate: the lowest version each platform may run, written to `appConfig/waybi` by the release
// workflows once a store build is approved (#1529). The same fields as Angelia's `appConfig/mobile`.
type GateDoc = { iosVersion?: string; androidVersion?: string; iosStoreUrl?: string; androidStoreUrl?: string };

export type Gate = { updateRequired: false } | { updateRequired: true; minimum: string; storeUrl: string };

/** Compares dotted versions number by number: 0.10.0 is newer than 0.9.3. */
export function isOlder(installed: string, minimum: string): boolean {
  const a = installed.split('.').map(Number);
  const b = minimum.split('.').map(Number);
  for (let part = 0; part < Math.max(a.length, b.length); part += 1) {
    const difference = (a[part] ?? 0) - (b[part] ?? 0);
    if (difference !== 0) return difference < 0;
  }
  return false;
}

/**
 * Whether this install must update before it can be used. An unreadable or missing gate never blocks: the app
 * opens, and the next read decides.
 */
export function useVersionGate(): Gate {
  const [gate, setGate] = useState<Gate>({ updateRequired: false });
  useEffect(() => {
    const installed = Application.nativeApplicationVersion;
    if (!installed) return;
    return onSnapshot(
      doc(getFirestore(getApp()), 'appConfig', 'waybi'),
      (snapshot) => {
        const data = (snapshot.data() ?? {}) as GateDoc;
        const minimum = Platform.OS === 'ios' ? data.iosVersion : data.androidVersion;
        // Never empty: with no published link, the platform's own store page (src/versionGate/storeLink.ts).
        const storeUrl = storeLinkFor(
          Platform.OS,
          Platform.OS === 'ios' ? data.iosStoreUrl : data.androidStoreUrl,
          Application.applicationId ?? 'dev.moondreams.waybi',
        );
        setGate(minimum && isOlder(installed, minimum) ? { updateRequired: true, minimum, storeUrl } : { updateRequired: false });
      },
      (error) => {
        // Unreadable (offline, or no read rule yet): the app opens, and the error is kept for the log.
        console.error('Version gate unreadable', error);
        setGate({ updateRequired: false });
      },
    );
  }, []);
  return gate;
}
