import { getApp } from '@react-native-firebase/app';
import {
  getInitialNotification,
  getMessaging,
  onNotificationOpenedApp,
  type RemoteMessage,
} from '@react-native-firebase/messaging';
import { router } from 'expo-router';
import { useEffect } from 'react';

import { checkInPathOf } from '@/data/checkIns';
import { lookedPathOf } from '@/looked/lookedModel';

import { reportPathOf } from './reportModel';

/** The notification that started Waybi is handed over again on every ask, so it opens its report once a run. */
let hasOpenedFirst = false;

/**
 * A tap on Waybi's notification opens what it's about (a report, an ask to check in, or who looked at them), whether
 * Waybi was closed or only out of sight.
 */
export function useReportNews(canOpen: boolean) {
  useEffect(() => {
    if (!canOpen) return undefined;
    const messaging = getMessaging(getApp());
    const open = (message: RemoteMessage | null) => {
      // A tab is gone to, not put on top of the one that's open.
      const tab = lookedPathOf(message?.data?.path);
      if (tab) return router.navigate(tab);
      // A report, or an ask to check in and its answer (src/data/checkIns.ts); anything else opens nothing.
      const path = reportPathOf(message?.data?.path) ?? checkInPathOf(message?.data?.path);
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
