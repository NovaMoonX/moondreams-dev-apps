import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { Button } from './Button';
import { Sheet } from './Sheet';

// Dreamer UI's useActionModal: `confirm` resolves true or false, `alert` resolves when it is closed. On a phone the
// question is a sheet from below; closing it any other way (a drag, a tap outside, back) counts as Cancel.
export type ConfirmOptions = { title?: string; message: ReactNode; confirmText?: string; cancelText?: string; destructive?: boolean };
export type AlertOptions = { title?: string; message: ReactNode; confirmText?: string; destructive?: boolean };
export type ActionModalContextValue = { confirm: (options: ConfirmOptions) => Promise<boolean>; alert: (options: AlertOptions) => Promise<void> };

type Ask = { kind: 'confirm'; options: ConfirmOptions } | { kind: 'alert'; options: AlertOptions };

const ActionModalContext = createContext<ActionModalContextValue | null>(null);

export function useActionModal(): ActionModalContextValue {
  const value = useContext(ActionModalContext);
  if (!value) throw new Error('useActionModal needs NativeUIProvider around the app');
  return value;
}

/**
 * Holds the open question and draws it as a sheet. Part of NativeUIProvider. A question asked while another is
 * still on screen waits until that one has slid away, and the sheet keeps its words until it has closed, so it
 * never shrinks to an empty handle on its way down.
 */
export function ActionModalProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Ask | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const answer = useRef<((confirmed: boolean) => void) | null>(null);
  const waiting = useRef<{ ask: Ask; resolve: (confirmed: boolean) => void }[]>([]);
  const onScreen = useRef(false);

  const showNext = useCallback(() => {
    const next = waiting.current.shift();
    if (!next) return;
    onScreen.current = true;
    answer.current = next.resolve;
    setShown(next.ask);
    setIsOpen(true);
  }, []);

  // A button press answers at once and starts the sheet down; the sheet's dismissal (by a button, a drag, a tap
  // outside or back) answers Cancel if nothing has answered yet, then shows the next question.
  const answerWith = useCallback((confirmed: boolean) => {
    answer.current?.(confirmed);
    answer.current = null;
    setIsOpen(false);
  }, []);
  const onDismissed = useCallback(() => {
    answer.current?.(false);
    answer.current = null;
    onScreen.current = false;
    setIsOpen(false);
    showNext();
  }, [showNext]);

  const open = useCallback(
    (ask: Ask) =>
      new Promise<boolean>((resolve) => {
        waiting.current.push({ ask, resolve });
        if (!onScreen.current) showNext();
      }),
    [showNext],
  );

  const value = useMemo<ActionModalContextValue>(
    () => ({
      confirm: (options) => open({ kind: 'confirm', options }),
      alert: async (options) => {
        await open({ kind: 'alert', options });
      },
    }),
    [open],
  );

  const options = shown?.options;
  return (
    <ActionModalContext.Provider value={value}>
      {children}
      <Sheet isOpen={isOpen} onClose={onDismissed} title={options?.title}>
        {options ? (
          <View className='gap-5'>
            {typeof options.message === 'string' ? (
              <Text className='font-sans text-popover-foreground text-base'>{options.message}</Text>
            ) : (
              options.message
            )}
            <View className='gap-1'>
              <Button size='full' variant={options.destructive ? 'destructive' : 'primary'} onPress={() => answerWith(true)}>
                {options.confirmText ?? (shown?.kind === 'alert' ? 'OK' : 'Confirm')}
              </Button>
              {shown?.kind === 'confirm' ? (
                // The canvas's "Not now": a quiet 48pt button in the ink colour.
                <Button size='md' variant='tertiary' className='w-full' onPress={() => answerWith(false)}>
                  {shown.options.cancelText ?? 'Cancel'}
                </Button>
              ) : null}
            </View>
          </View>
        ) : null}
      </Sheet>
    </ActionModalContext.Provider>
  );
}
