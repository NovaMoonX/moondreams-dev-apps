import { useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { TOAST_APP_LABELS } from '@components/toastTypeStyles';
import { afterBackLayersClose } from '@hooks/useBackHistory';
import { getRegistryAppForPath } from '@lib/app';
import { hasUnsavedWork } from '@lib/app/unsavedWork';
import { readPushMessage, type PushMessage } from '@lib/notifications/pushMessage';
import { generateUuid } from '@/utils/idUtils';

const TOAST_DURATION_MS = 12_000;
// The worker posts the tap again 3 seconds after opening a new window for it.
const OPENED_BY_TAP_MS = 30_000;
const LANDED_ON = window.location.href;

/** Takes a tapped notification to its own page when the site is already open (the worker only brings the window forward), and shows a push that arrives while the site is in front when its sender asked for that. */
export function usePushMessages() {
  const navigate = useNavigate();
  const { addToast } = useToast();
  const isLandingTapRef = useRef(true);

  const showToast = useCallback(
    (message: PushMessage, description: string, onOpen: () => void) => {
      const id = generateUuid();
      const appName = getRegistryAppForPath(
        new URL(message.path, window.location.origin).pathname,
      )?.name;
      if (appName) TOAST_APP_LABELS.set(id, appName);
      addToast({
        id,
        title: message.title,
        description,
        type: 'reminder',
        duration: TOAST_DURATION_MS,
        action: { label: 'View', onClick: onOpen },
      });
    },
    [addToast],
  );

  useEffect(() => {
    const worker = navigator.serviceWorker;
    if (!worker) return;

    const open = (path: string) =>
      afterBackLayersClose(() => void navigate(path));

    const handleTap = (message: PushMessage) => {
      const isOpenedByThisTap =
        isLandingTapRef.current &&
        performance.now() < OPENED_BY_TAP_MS &&
        new URL(message.path, window.location.origin).href === LANDED_ON;
      isLandingTapRef.current = false;
      if (isOpenedByThisTap) return;
      if (hasUnsavedWork()) {
        showToast(
          message,
          'Viewing it closes what you were working on here.',
          () => void navigate(message.path),
        );
        return;
      }
      open(message.path);
    };

    const handleMessage = (event: MessageEvent) => {
      const message = readPushMessage(event.data, window.location.origin);
      if (message === null) return;
      if (message.kind === 'tapped') {
        handleTap(message);
        return;
      }
      if (message.isShownInPage && document.visibilityState === 'visible') {
        showToast(message, message.body, () => handleTap(message));
      }
    };

    worker.addEventListener('message', handleMessage);
    return () => worker.removeEventListener('message', handleMessage);
  }, [navigate, showToast]);
}
