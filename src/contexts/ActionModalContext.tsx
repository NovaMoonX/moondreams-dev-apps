import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';

import { ActionModal } from '@moondreamsdev/dreamer-ui/components';
import { ActionModalContext } from '@moondreamsdev/dreamer-ui/hooks';
import type {
  ActionModalContextValue,
  AlertOptions,
  ConfirmOptions,
} from '@moondreamsdev/dreamer-ui/providers';

import {
  STEP_TIMEOUT_MS,
  stopSteppingBack,
  useSheetHistory,
} from '@/hooks/useBackHistory';

type ActionModalState =
  | ({ type: 'confirm'; resolve: (value: boolean) => void } & ConfirmOptions)
  | ({ type: 'alert'; resolve: () => void } & AlertOptions);

// Dreamer UI's provider, with the dialog registered as a back layer so Back answers it as Cancel.
export function ActionModalProvider({ children }: { children: ReactNode }) {
  const [modal, setModal] = useState<ActionModalState | null>(null);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        stopSteppingBack();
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

  const answerRef = useRef<boolean | null>(null);
  const fallbackRef = useRef<number | null>(null);

  const settle = (question: ActionModalState, isConfirmed: boolean) => {
    if (fallbackRef.current !== null) window.clearTimeout(fallbackRef.current);
    fallbackRef.current = null;
    answerRef.current = null;
    if (question.type === 'confirm') question.resolve(isConfirmed);
    else question.resolve();
    setModal((current) => (current === question ? null : current));
  };

  const answer = () => {
    if (modal !== null) settle(modal, answerRef.current ?? false);
  };

  const { dialogId, onDialogClose } = useSheetHistory(modal !== null, answer);

  // Yes steps back off the dialog's entry before it resolves, so a door the caller opens next lands above the page, not above a dead entry.
  // Dreamer UI's yes button also calls onClose; that close waits for the step back.
  const closeUnlessAnswered = () => {
    if (answerRef.current === null) onDialogClose();
  };

  const confirmByBack = () => {
    if (answerRef.current !== null || modal === null) return;
    const question = modal;
    answerRef.current = true;
    window.history.back();
    // A step back that never lands still answers this question, never a later one.
    fallbackRef.current = window.setTimeout(() => {
      fallbackRef.current = null;
      settle(question, true);
    }, STEP_TIMEOUT_MS);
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
