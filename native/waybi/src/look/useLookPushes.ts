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

import { wake } from './lookWake';

// A tap on a Look now notification opens its screen (#1784). Only `/look/...` paths: no other Waybi push opens a
// screen from a tap yet (an item on the PR). With Waybi open, the phone shows no notification itself, so a Look one
// shows as a toast with a button to its screen: the person is always told someone is looking (#1771).

const lookPath = (message: RemoteMessage | null) => {
  const path = message?.data?.path;
  return typeof path === 'string' && /^\/look\/(from\/)?[A-Za-z0-9_-]{1,128}$/.test(path) ? path : null;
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
      const path = lookPath(message);
      if (path) router.push(path as never);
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
