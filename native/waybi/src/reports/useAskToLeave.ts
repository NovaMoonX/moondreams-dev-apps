import { useActionModal } from '@moondreams/native-ui';
import { useCallback } from 'react';

/** Asks before words that aren't sent yet are lost, for `useLeaveGuard`. */
export function useAskToLeave(): (proceed: () => void) => void {
  const { confirm } = useActionModal();
  return useCallback(
    (proceed) => {
      void confirm({
        title: 'Leave without sending?',
        message: 'What you wrote won’t be kept.',
        confirmText: 'Leave',
        cancelText: 'Keep writing',
        destructive: true,
      }).then((isLeaving) => {
        if (isLeaving) proceed();
      });
    },
    [confirm],
  );
}
