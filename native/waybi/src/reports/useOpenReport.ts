import { router, useSegments } from 'expo-router';
import { useCallback } from 'react';

import { useAuth } from '@/auth/AuthProvider';
import { createStore, useStore } from '@/lib/valueStore';

import { type ScreenPicture, takeScreenPicture } from '../../modules/waybi-picture';

import { hasDraft, startDraft, throwAwayPicture } from './draft';
import { lastErrorCode } from './lastError';
import { reportScreen } from './screens';

/** The form never waits longer than this for the picture. */
const PICTURE_WAIT_MS = 1500;

let picturing: Promise<ScreenPicture | null> | null = null;
let isOpening = false;

/** True while the update screen is in front: it has no way to another screen, so a report can't open over it. */
export const reportsAreClosed = createStore(false);

/** Whether the form is open, or about to be: a second one would throw the first one's picture away. */
export const isReporting = () => isOpening || hasDraft();

/** The screen as it is now, or null when it can't be pictured: a report goes without one, never not at all. */
export async function pictureNow(): Promise<ScreenPicture | null> {
  // Two asks at the same moment (a shake and a tap) share one picture: each new one deletes the last.
  const picture =
    picturing ??
    takeScreenPicture()
      .catch((error: unknown) => {
        console.warn('Waybi could not picture its screen', error);
        return null;
      })
      .finally(() => {
        picturing = null;
      });
  picturing = picture;
  return Promise.race([picture, new Promise<null>((resolve) => setTimeout(() => resolve(null), PICTURE_WAIT_MS))]);
}

/** Whether this screen can offer a report: signed in, not while one is written or read, not on the update screen. */
export function useCanReport(): boolean {
  const { user } = useAuth();
  const [first] = useSegments() as readonly string[];
  const isClosed = useStore(reportsAreClosed);
  return user !== null && !isClosed && first !== 'report' && first !== 'reports';
}

/**
 * Opens **Report a problem** about the screen in front, with a picture of it taken first. A picture taken earlier, as
 * for a shake, is passed in.
 */
export function useOpenReport(): (taken?: ScreenPicture | null) => Promise<void> {
  const segments = useSegments() as readonly string[];
  return useCallback(
    async (taken) => {
      if (isReporting()) return throwAwayPicture(taken ?? null);
      isOpening = true;
      try {
        const picture = taken === undefined ? await pictureNow() : taken;
        startDraft({ about: reportScreen(segments), picture, errorCode: lastErrorCode() });
        router.push('/report');
      } finally {
        isOpening = false;
      }
    },
    [segments],
  );
}
