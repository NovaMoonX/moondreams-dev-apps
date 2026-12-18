import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';

import { ActionModal } from '@moondreamsdev/dreamer-ui/components';
import { ActionModalContext } from '@moondreamsdev/dreamer-ui/hooks';
import type {
  ActionModalContextValue,
  AlertOptions,
  ConfirmOptions,
} from '@moondreamsdev/dreamer-ui/providers';

import { useSheetHistory } from '@/hooks/useBackHistory';

type ActionModalState =
  | ({ type: 'confirm'; resolve: (value: boolean) => void } & ConfirmOptions)
  | ({ type: 'alert'; resolve: () => void } & AlertOptions);

// Dreamer UI's provider, with the dialog registered as a back layer so Back answers it as Cancel.
export function ActionModalProvider({ children }: { children: ReactNode }) {
  const [modal, setModal] = useState<ActionModalState | null>(null);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setModal({ ...options, type: 'confirm', resolve });
      }),
    [],
  );

  const alert = useCallback(
    (options: AlertOptions) =>
      new Promise<void>((resolve) => {
        setModal({ ...options, type: 'alert', resolve });
      }),
    [],
  );

  const settle = (isConfirmed: boolean) => {
    if (modal === null) return;
    if (modal.type === 'confirm') modal.resolve(isConfirmed);
    else modal.resolve();
    setModal(null);
  };

  const answerRef = useRef<boolean | null>(null);
  const answer = () => {
    settle(answerRef.current ?? false);
    answerRef.current = null;
  };

  const { dialogId, onDialogClose } = useSheetHistory(modal !== null, answer);

  // Yes steps back off the dialog's entry before it resolves, so a door the caller opens next lands above the page, not above a dead entry.
  // Dreamer UI's yes button also calls onClose; that close waits for the step back.
  const closeUnlessAnswered = () => {
    if (answerRef.current === null) onDialogClose();
  };

  const confirmByBack = () => {
    if (answerRef.current !== null) return;
    answerRef.current = true;
    window.history.back();
    window.setTimeout(() => {
      if (answerRef.current === true) answer();
    }, 1000);
  };

  const value = useMemo<ActionModalContextValue>(
    () => ({ confirm, alert }),
    [confirm, alert],
  );

  return (
    <ActionModalContext.Provider value={value}>
      {children}
      {modal?.type === 'confirm' && (
        <ActionModal
          id={dialogId}
          isOpen
          type='confirm'
          title={modal.title}
          message={modal.message}
          confirmText={modal.confirmText}
          cancelText={modal.cancelText}
          destructive={modal.destructive}
          onClose={closeUnlessAnswered}
          onConfirm={confirmByBack}
        />
      )}
      {modal?.type === 'alert' && (
        <ActionModal
          id={dialogId}
          isOpen
          type='alert'
          title={modal.title}
          message={modal.message}
          confirmText={modal.confirmText}
          destructive={modal.destructive}
          onClose={closeUnlessAnswered}
          onConfirm={confirmByBack}
        />
      )}
    </ActionModalContext.Provider>
  );
}
