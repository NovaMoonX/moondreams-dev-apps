import { getApp } from '@react-native-firebase/app';
import {
  getInitialNotification,
  getMessaging,
  onNotificationOpenedApp,
  type RemoteMessage,
} from '@react-native-firebase/messaging';
import { router } from 'expo-router';
import { useEffect } from 'react';

import { reportPathOf } from './reportModel';

/** The notification that started Waybi is handed over again on every ask, so it opens its report once a run. */
let hasOpenedFirst = false;

/** A tap on a notification about a report opens that report, whether Waybi was closed or only out of sight. */
export function useReportNews(canOpen: boolean) {
  useEffect(() => {
    if (!canOpen) return undefined;
    const messaging = getMessaging(getApp());
    const open = (message: RemoteMessage | null) => {
      const path = reportPathOf(message?.data?.path);
      if (path) router.push(path);
    };
    if (!hasOpenedFirst) {
      hasOpenedFirst = true;
      getInitialNotification(messaging)
        .then(open)
        .catch((error: unknown) => console.warn('Waybi could not read the notification it opened from', error));
    }
    return onNotificationOpenedApp(messaging, open);
  }, [canOpen]);
}
