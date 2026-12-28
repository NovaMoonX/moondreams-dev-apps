import { router, useSegments } from 'expo-router';
import { useCallback, useRef } from 'react';

import { type ScreenPicture, takeScreenPicture } from '../../modules/waybi-picture';

import { startDraft } from './draft';
import { lastErrorCode } from './lastError';
import { reportScreen } from './screens';

/** The form never waits longer than this for the picture. */
const PICTURE_WAIT_MS = 1500;

/** The screen as it is now, or null when it can't be pictured: a report goes without one, never not at all. */
export async function pictureNow(): Promise<ScreenPicture | null> {
  const picture = takeScreenPicture().catch((error: unknown) => {
    console.warn('Waybi could not picture its screen', error);
    return null;
  });
  return Promise.race([picture, new Promise<null>((resolve) => setTimeout(() => resolve(null), PICTURE_WAIT_MS))]);
}

/** Whether a report is being written or read now, where another one is never offered. */
export const isInReports = (segments: readonly string[]) => segments[0] === 'report' || segments[0] === 'reports';

/**
 * Opens **Report a problem** about the screen in front, with a picture of it taken first. A picture taken earlier, as
 * for a shake, is passed in.
 */
export function useOpenReport(): (taken?: ScreenPicture | null) => Promise<void> {
  const segments = useSegments() as readonly string[];
  const isOpening = useRef(false);
  return useCallback(
    async (taken) => {
      if (isOpening.current) return;
      isOpening.current = true;
      try {
        const picture = taken === undefined ? await pictureNow() : taken;
        startDraft({ about: reportScreen(segments), picture, errorCode: lastErrorCode() });
        router.push('/report');
      } finally {
        isOpening.current = false;
      }
    },
    [segments],
  );
}
