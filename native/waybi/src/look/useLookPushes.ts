import { getApp } from '@react-native-firebase/app';
import {
  getInitialNotification,
  getMessaging,
  onMessage,
  onNotificationOpenedApp,
  type RemoteMessage,
} from '@react-native-firebase/messaging';
import { useToast } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';

import { checkInPathOf } from '@/data/checkIns';
import { reportPathOf } from '@/reports/reportModel';

import { wake } from './lookWake';
import { pushTarget } from './pushTarget';

// A tap on a Waybi notification opens what it's about (pushTarget.ts): Look now's screens, and the map on a person
// for a check-in reply or a place alert. With Waybi open, the phone shows no notification itself, so a Look one shows
// as a toast with a button to its screen: the person is always told someone is looking (#1771).

const lookPath = (message: RemoteMessage | null) => {
  const target = pushTarget(message?.data?.path);
  return typeof target === 'string' ? target : null;
};

/** While signed in: a Look push in front wakes Live and shows as a toast, and a tap on one opens its screen. */
export function useLookPushes(uid: string | null): void {
  const { addToast } = useToast();
  // Kept in a ref so a new toast function never sets up the listeners again (which would open the first tap twice).
  const toast = useRef(addToast);
  useEffect(() => {
    toast.current = addToast;
  }, [addToast]);
  useEffect(() => {
    if (uid === null) return;
    const messaging = getMessaging(getApp());
    const open = (message: RemoteMessage | null) => {
      // Reports and check-in asks are opened by useReportNews; opening them here too would open two screens.
      if (reportPathOf(message?.data?.path) || checkInPathOf(message?.data?.path)?.startsWith('/check-in/')) return;
      const target = pushTarget(message?.data?.path);
      if (target) router.push(target as never);
    };
    getInitialNotification(messaging)
      .then(open)
      .catch(() => undefined);
    const stopOpen = onNotificationOpenedApp(messaging, open);
    const stopFront = onMessage(messaging, (message) => {
      void wake(message);
      const path = lookPath(message);
      const title = message.notification?.title;
      if (path && title)
        toast.current({
          title,
          description: message.notification?.body,
          duration: 8000,
          action: { label: 'Open', onClick: () => router.push(path as never) },
        });
    });
    return () => {
      stopOpen();
      stopFront();
    };
  }, [uid]);
}
