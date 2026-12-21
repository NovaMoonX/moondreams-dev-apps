import { useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import { holdUnsavedWork } from '@lib/app/unsavedWork';

interface UseDiscardGuardOptions {
  /** The form holds something the person typed or chose since it opened. */
  isDirty: boolean;
  onClose: () => void;
  /** A save in flight: leaving waits for it. */
  isBusy?: boolean;
  title?: string;
  message?: string;
  /** The leaving button, "Discard" unless the work is something other than typed input. */
  confirmText?: string;
  /** The staying button. */
  cancelText?: string;
  /** Leaving loses something; false when it only steps away from work that is kept. */
  isDestructive?: boolean;
  /** A host sheet's way to ask through this guard: filled with the guarded close while mounted, so the host's own close (its X, swipe, Back) calls `closeRef.current ?? hostClose`. */
  closeRef?: RefObject<(() => void) | null>;
}

/** The one way out of a form holding typed work: asks Keep editing / Discard once, and leaves at once when nothing was typed. Pass it to every route out (the close button, Escape, the back gesture, Cancel). */
export function useDiscardGuard({
  isDirty,
  onClose,
  isBusy = false,
  title = 'Discard what you typed?',
  message = 'It will not be saved.',
  confirmText = 'Discard',
  cancelText = 'Keep editing',
  isDestructive = true,
  closeRef,
}: UseDiscardGuardOptions) {
  const { confirm } = useActionModal();
  const isAskingRef = useRef(false);

  useEffect(() => {
    if (!isDirty) return;
    return holdUnsavedWork();
  }, [isDirty]);

  const requestClose = async () => {
    if (isBusy || isAskingRef.current) return;
    if (!isDirty) {
      onClose();
      return;
    }
    isAskingRef.current = true;
    const isDiscarded = await confirm({
      title,
      message,
      confirmText,
      cancelText,
      destructive: isDestructive,
    });
    isAskingRef.current = false;
    if (isDiscarded) onClose();
  };

  const result = () => {
    void requestClose();
  };
  const resultRef = useRef(result);
  useLayoutEffect(() => {
    resultRef.current = result;
  });
  useLayoutEffect(() => {
    if (!closeRef) return;
    closeRef.current = () => resultRef.current();
    return () => {
      closeRef.current = null;
    };
  }, [closeRef]);
  return result;
}
